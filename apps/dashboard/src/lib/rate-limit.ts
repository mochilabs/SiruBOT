import { NextResponse } from "next/server";
import { isIP } from "node:net";

import { getClientIpHeader } from "@/lib/env";
import { isRedisEnabled, redisEval } from "@/lib/redis";

export interface RateRule {
  limit: number;
  windowMs: number;
}

export const WRITE_RATE: RateRule = { limit: 12, windowMs: 60_000 };
export const READ_RATE: RateRule = { limit: 30, windowMs: 60_000 };
// Live player controls (skip, volume, EQ) are small and come in bursts while someone is listening.
export const PLAYER_CONTROL_RATE: RateRule = { limit: 40, windowMs: 60_000 };
export const HEAVY_WRITE_RATE: RateRule = { limit: 5, windowMs: 60_000 };
export const UPLOAD_RATE: RateRule = { limit: 10, windowMs: 60_000 };
// 권한 확인 전에 거는 사용자 단위 총량이라, 설정 화면이 한 번에 보내는 요청보다 넉넉해요.
export const GUILD_ACCESS_RATE: RateRule = { limit: 300, windowMs: 60_000 };
export const PUBLIC_RATE: RateRule = { limit: 120, windowMs: 60_000 };

// Re-seed math.random per call: Redis < 7 fixes the PRNG seed per Lua script execution.
const SLIDING_WINDOW_SCRIPT = `
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)
  local windowMs = tonumber(ARGV[1])
  local limit = tonumber(ARGV[2])

  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - windowMs)
  local count = redis.call('ZCARD', KEYS[1])

  if count >= limit then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return {0, tonumber(oldest[2]) + windowMs - now}
  end

  math.randomseed(time[1] * 1000000 + time[2])
  local member = tostring(now) .. ':' .. tostring(math.random(0, 999999))
  redis.call('ZADD', KEYS[1], now, member)
  redis.call('PEXPIRE', KEYS[1], windowMs)
  return {1, 0}
`;

const buckets = new Map<string, number[]>();
const MAX_BUCKETS = 10_000;
const REDIS_WARN_COOLDOWN_MS = 60_000;

let lastRedisFailureWarnAt = 0;

function warnRedisFallback(): void {
  const now = Date.now();
  if (now - lastRedisFailureWarnAt < REDIS_WARN_COOLDOWN_MS) return;
  lastRedisFailureWarnAt = now;
  console.warn(
    "[rate-limit] Redis 분산 윈도우 실행 실패 — 인메모리 한도(degraded)로 폴백해요.",
  );
}

function rateLimit(
  key: string,
  rule: RateRule,
): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter(
    (at) => now - at < rule.windowMs,
  );

  if (hits.length >= rule.limit) {
    buckets.set(key, hits);
    return { ok: false, retryAfterMs: rule.windowMs - (now - hits[0]) + 1 };
  }

  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > MAX_BUCKETS) {
    for (const [bucketKey, timestamps] of buckets) {
      if (timestamps.every((at) => now - at >= rule.windowMs))
        buckets.delete(bucketKey);
      if (buckets.size <= MAX_BUCKETS) break;
    }
  }

  return { ok: true, retryAfterMs: 0 };
}

export function rateKey(...parts: (string | null | undefined)[]): string {
  return parts.map((part) => part ?? "-").join(":");
}

const ANONYMOUS_SUBJECT = "anonymous";

// Only the header named in CLIENT_IP_HEADER is trusted: the front proxy must overwrite it, or clients could spoof buckets.
function anonymousSubject(headers: Headers): string {
  const headerName = getClientIpHeader();
  const ip = headerName ? headers.get(headerName)?.trim() ?? "" : "";
  const version = isIP(ip);
  if (version === 0) return ANONYMOUS_SUBJECT;
  return `ip:${version === 6 ? ipv6Network(ip) : ip}`;
}

// 한 사람이 /64 대역을 통째로 쓰므로 IPv6는 앞 64비트로 묶어요.
function ipv6Network(ip: string): string {
  const canonical = new URL(`http://[${ip.replace(/%.*$/, "")}]/`).hostname.slice(1, -1);
  const [head, tail] = canonical.split("::") as [string, string?];
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : 8 - headGroups.length - tailGroups.length;
  return [...headGroups, ...Array<string>(zeros).fill("0"), ...tailGroups].slice(0, 4).join(":");
}

export function publicReadLimit(
  userId: string | undefined,
  headers: Headers,
): { subject: string; rule: RateRule } {
  return userId
    ? { subject: userId, rule: READ_RATE }
    : { subject: anonymousSubject(headers), rule: PUBLIC_RATE };
}

export async function guardRateLimit(
  key: string,
  rule: RateRule,
): Promise<NextResponse | null> {
  if (!isRedisEnabled()) {
    return rateLimitResponse(rateLimit(key, rule));
  }

  const result = await redisEval<number[]>(SLIDING_WINDOW_SCRIPT, [key], [
    rule.windowMs,
    rule.limit,
  ]);

  if (result === null) {
    warnRedisFallback();
    return rateLimitResponse(rateLimit(key, rule));
  }

  return rateLimitResponse({
    ok: result[0] === 1,
    retryAfterMs: result[1] ?? 0,
  });
}

function rateLimitResponse(
  result: { ok: boolean; retryAfterMs: number },
): NextResponse | null {
  if (result.ok) return null;
  return NextResponse.json(
    { error: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요." },
    {
      status: 429,
      headers: { "Retry-After": String(Math.ceil(result.retryAfterMs / 1000)) },
    },
  );
}
