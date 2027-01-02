import { BoundedMap } from "@sirubot/utils/boundedMap";

import { isRedisEnabled, redisGet, redisSet } from "@/lib/redis";
import type { DiscordGuild } from "@/types/discord";

const MANAGE_GUILD = BigInt(0x20);
const ADMINISTRATOR = BigInt(0x8);

export function hasManageablePermissions(
  permissions: string | number | bigint,
): boolean {
  try {
    const bits = BigInt(permissions);
    return (
      (bits & MANAGE_GUILD) === MANAGE_GUILD ||
      (bits & ADMINISTRATOR) === ADMINISTRATOR
    );
  } catch {
    return false;
  }
}

export type CanManageResult =
  | { status: "ok"; manageable: boolean }
  | { status: "unavailable" }
  | { status: "invalid-token" };

const OK_CACHE_TTL_MS = 60_000;
const UNAVAILABLE_CACHE_TTL_MS = 10_000;
// 방금 만들거나 들어간 서버가 60초 동안 안 보이지 않게, 목록에 없는 서버는 이 간격으로 다시 확인해요.
const MISSING_GUILD_REFRESH_MS = 10_000;
const CACHE_MAX_ENTRIES = 500;
const DISCORD_TIMEOUT_MS = 8_000;

interface CachedGuild extends GuildMeta {
  manageable: boolean;
}

type GuildList =
  | { status: "ok"; guilds: Record<string, CachedGuild> }
  | { status: "unavailable" }
  | { status: "invalid-token" };

interface GuildListEntry {
  fetchedAt: number;
  list: GuildList;
}

// Keyed by user, not user:guild: cycling through guild ids must not cause a Discord call per id.
const listCache = new BoundedMap<string, GuildListEntry>(CACHE_MAX_ENTRIES);

// Coalesce concurrent /users/@me/guilds calls per user to avoid 429s.
const inflight = new Map<string, Promise<GuildList>>();

function cacheTtlMs(list: GuildList): number {
  return list.status === "ok"
    ? OK_CACHE_TTL_MS
    : list.status === "unavailable"
      ? UNAVAILABLE_CACHE_TTL_MS
      : 0;
}

function answersFor(entry: GuildListEntry, guildId: string): boolean {
  const age = Date.now() - entry.fetchedAt;
  if (age >= cacheTtlMs(entry.list)) return false;
  if (entry.list.status !== "ok" || Object.hasOwn(entry.list.guilds, guildId)) return true;
  return age < MISSING_GUILD_REFRESH_MS;
}

function redisKey(userId: string): string {
  return `guild-list:${userId}`;
}

async function readRedisEntry(userId: string): Promise<GuildListEntry | null> {
  if (!isRedisEnabled()) return null;
  try {
    const raw = await redisGet(redisKey(userId));
    return raw === null ? null : (JSON.parse(raw) as GuildListEntry);
  } catch {
    return null;
  }
}

async function writeCaches(userId: string, list: GuildList): Promise<void> {
  const ttl = cacheTtlMs(list);
  if (ttl === 0) return;
  const entry: GuildListEntry = { fetchedAt: Date.now(), list };
  listCache.set(userId, entry);
  if (!isRedisEnabled()) return;
  try {
    await redisSet(redisKey(userId), JSON.stringify(entry), ttl);
  } catch {
  }
}

export interface GuildMeta {
  name: string;
  icon: string | null;
}

export type UserDiscordGuildsResult =
  | { status: "ok"; guilds: DiscordGuild[] }
  | { status: "invalid-token" }
  | { status: "unavailable"; retryable: boolean }
  | { status: "error" };

export async function fetchUserDiscordGuilds(
  accessToken: string,
): Promise<UserDiscordGuildsResult> {
  try {
    const res = await fetch("https://discord.com/api/v10/users/@me/guilds", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
    });
    if (res.status === 401) {
      return { status: "invalid-token" };
    }
    if (res.status === 429) {
      return { status: "unavailable", retryable: false };
    }
    if (res.status >= 500) {
      return { status: "unavailable", retryable: true };
    }
    if (!res.ok) {
      return { status: "error" };
    }
    const guilds: unknown = await res.json();
    return {
      status: "ok",
      guilds: Array.isArray(guilds) ? (guilds as DiscordGuild[]) : [],
    };
  } catch {
    return { status: "unavailable", retryable: true };
  }
}

async function fetchGuildList(accessToken: string): Promise<GuildList> {
  let fetched = await fetchUserDiscordGuilds(accessToken);
  if (fetched.status === "unavailable" && fetched.retryable) fetched = await fetchUserDiscordGuilds(accessToken);

  if (fetched.status === "invalid-token" || fetched.status === "unavailable") return { status: fetched.status };
  if (fetched.status === "error") return { status: "ok", guilds: {} };
  const entries = fetched.guilds.map((guild): [string, CachedGuild] => [
    guild.id,
    { name: guild.name ?? "", icon: guild.icon ?? null, manageable: hasManageablePermissions(guild.permissions) },
  ]);
  return { status: "ok", guilds: Object.fromEntries(entries) };
}

export async function resolveCanManage(
  accessToken: string,
  userId: string,
  guildId: string,
): Promise<CanManageResult> {
  return (await resolveGuildsInfo(accessToken, userId, guildId)).result;
}

export type GuildMembershipResult =
  | { status: "ok"; isMember: boolean; manageable: boolean }
  | { status: "unavailable" }
  | { status: "invalid-token" };

export async function resolveGuildMembership(
  accessToken: string,
  userId: string,
  guildId: string,
): Promise<GuildMembershipResult> {
  const { result, meta } = await resolveGuildsInfo(accessToken, userId, guildId);
  if (result.status === "unavailable" || result.status === "invalid-token") {
    return { status: result.status };
  }
  return { status: "ok", isMember: meta !== null, manageable: result.manageable };
}

function pickGuild(list: GuildList, guildId: string): { result: CanManageResult; meta: GuildMeta | null } {
  if (list.status !== "ok") return { result: { status: list.status }, meta: null };
  const guild = Object.hasOwn(list.guilds, guildId) ? list.guilds[guildId] : undefined;
  return {
    result: { status: "ok", manageable: guild?.manageable ?? false },
    meta: guild ? { name: guild.name, icon: guild.icon } : null,
  };
}

async function loadGuildList(accessToken: string, userId: string): Promise<GuildList> {
  const existing = inflight.get(userId);
  if (existing) return existing;

  const pending = (async () => {
    const list = await fetchGuildList(accessToken);
    await writeCaches(userId, list);
    return list;
  })().finally(() => {
    if (inflight.get(userId) === pending) inflight.delete(userId);
  });

  inflight.set(userId, pending);
  return pending;
}

async function resolveGuildsInfo(
  accessToken: string,
  userId: string,
  guildId: string,
): Promise<{ result: CanManageResult; meta: GuildMeta | null }> {
  const cached = listCache.get(userId);
  if (cached && answersFor(cached, guildId)) return pickGuild(cached.list, guildId);

  const shared = await readRedisEntry(userId);
  if (shared && answersFor(shared, guildId)) return pickGuild(shared.list, guildId);

  return pickGuild(await loadGuildList(accessToken, userId), guildId);
}

export async function resolveUserGuildIds(accessToken: string, userId: string): Promise<string[] | null> {
  const fresh = (entry: GuildListEntry | null | undefined) => (entry && Date.now() - entry.fetchedAt < cacheTtlMs(entry.list) ? entry.list : null);
  const list = fresh(listCache.get(userId)) ?? fresh(await readRedisEntry(userId)) ?? (await loadGuildList(accessToken, userId));
  return list.status === "ok" ? Object.keys(list.guilds) : null;
}

export async function resolveGuildMeta(
  accessToken: string,
  userId: string,
  guildId: string,
): Promise<GuildMeta | null> {
  return (await resolveGuildsInfo(accessToken, userId, guildId)).meta;
}
