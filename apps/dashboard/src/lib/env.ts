import { z } from "zod";

// Parsed on each call (not at module load) so runtime env changes in tests take effect immediately.
const dataApiEnvSchema = z
  .object({
    DATA_API_URL: z.string().default("http://localhost:3002"),
    DATA_API_AUTH_KEY: z.string().optional(),
    AUTH_KEY: z.string().optional(),
  })
  .transform((env) => ({
    url: env.DATA_API_URL,
    authKey: (env.DATA_API_AUTH_KEY || env.AUTH_KEY || "").trim(),
  }));

const storageEnvSchema = z
  .object({
    STORAGE_URL: z.string().default("http://localhost:3003"),
    STORAGE_AUTH_KEY: z.string().optional(),
    AUTH_KEY: z.string().optional(),
  })
  .transform((env) => ({
    url: env.STORAGE_URL,
    authKey: (env.STORAGE_AUTH_KEY || env.AUTH_KEY || "").trim(),
  }));

const shardManagerEnvSchema = z
  .object({
    SHARD_MANAGER_URL: z.string().default("http://localhost:3001"),
    SHARD_MANAGER_AUTH_KEY: z.string().optional(),
  })
  .transform((env) => ({
    url: env.SHARD_MANAGER_URL,
    authKey: env.SHARD_MANAGER_AUTH_KEY,
  }));

const voiceServerEnvSchema = z.object({
  LAVALINK_STATS_URL: z.string().default("https://lavalink.siru.life"),
});

const adminIdsEnvSchema = z.object({
  DASHBOARD_ADMIN_IDS: z.string().optional(),
});

const redisEnvSchema = z.object({
  REDIS_URL: z.string().optional(),
});

const clientIpEnvSchema = z.object({
  CLIENT_IP_HEADER: z.string().trim().optional(),
});

const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().optional(),
});

const sessionSecretEnvSchema = z
  .object({
    AUTH_SECRET: z.string().optional(),
    NEXTAUTH_SECRET: z.string().optional(),
  })
  .transform((env) => env.AUTH_SECRET ?? env.NEXTAUTH_SECRET);

const discordOAuthEnvSchema = z.object({
  DISCORD_CLIENT_ID: z.string().optional(),
  DISCORD_CLIENT_SECRET: z.string().optional(),
});

const turnstileEnvSchema = z.object({
  TURNSTILE_SITE_KEY: z.string().trim().optional(),
  TURNSTILE_SECRET_KEY: z.string().trim().optional(),
});

const panelLyricsEnvSchema = z.object({
  NOTIFIER_PANEL_LYRICS: z.string().optional(),
});

export function getDataApiEnv(): { url: string; authKey: string } {
  return dataApiEnvSchema.parse(process.env);
}

export function getStorageEnv(): { url: string; authKey: string } {
  return storageEnvSchema.parse(process.env);
}

export function getShardManagerEnv(): { url: string; authKey: string | undefined } {
  return shardManagerEnvSchema.parse(process.env);
}

export function getVoiceServerStatsUrl(): string {
  return voiceServerEnvSchema.parse(process.env).LAVALINK_STATS_URL;
}

export function getDashboardAdminIdsRaw(): string {
  return (adminIdsEnvSchema.parse(process.env).DASHBOARD_ADMIN_IDS ?? "").trim();
}

/** Same rule as the bot: enabled by default, only "false" turns the feature off. */
export function isPanelLyricsEnabled(): boolean {
  return (panelLyricsEnvSchema.parse(process.env).NOTIFIER_PANEL_LYRICS ?? "true").trim().toLowerCase() !== "false";
}

export function getRedisUrl(): string | undefined {
  return redisEnvSchema.parse(process.env).REDIS_URL;
}

export function getClientIpHeader(): string | undefined {
  return clientIpEnvSchema.parse(process.env).CLIENT_IP_HEADER || undefined;
}

export function getDatabaseUrl(): string | undefined {
  return databaseEnvSchema.parse(process.env).DATABASE_URL;
}

export function getSessionSecret(): string | undefined {
  return sessionSecretEnvSchema.parse(process.env);
}

export function getDiscordOAuthEnv(): { clientId: string | undefined; clientSecret: string | undefined } {
  const env = discordOAuthEnvSchema.parse(process.env);
  return { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET };
}

/** Null unless both keys are set: the verification page needs both. */
export function getTurnstileEnv(): { siteKey: string; secretKey: string } | null {
  const { TURNSTILE_SITE_KEY: siteKey, TURNSTILE_SECRET_KEY: secretKey } = turnstileEnvSchema.parse(process.env);
  return siteKey && secretKey ? { siteKey, secretKey } : null;
}

const MIN_PRODUCTION_KEY_LENGTH = 32;
const PLACEHOLDER_KEYS = new Set(["youshallnotpass", "changeme", "secret", "password", "key"]);

function isStrongSecret(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= MIN_PRODUCTION_KEY_LENGTH && !PLACEHOLDER_KEYS.has(trimmed.toLowerCase());
}

export function assertProductionSecrets(env: Record<string, string | undefined> = process.env): void {
  if (env.NODE_ENV !== "production" || env.NEXT_PHASE === "phase-production-build") return;

  const sessionSecret = (env.AUTH_SECRET ?? env.NEXTAUTH_SECRET ?? "").trim();
  if (!sessionSecret) {
    throw new Error("프로덕션에서는 AUTH_SECRET(또는 NEXTAUTH_SECRET)이 필요해요.");
  }
  if (!isStrongSecret(sessionSecret)) {
    throw new Error(`프로덕션에서 AUTH_SECRET이 너무 약해요 (${MIN_PRODUCTION_KEY_LENGTH}자 이상의 무작위 키가 필요해요).`);
  }

  const serviceKeys = [
    ["AUTH_KEY", env.AUTH_KEY],
    ["DATA_API_AUTH_KEY", env.DATA_API_AUTH_KEY],
    ["STORAGE_AUTH_KEY", env.STORAGE_AUTH_KEY],
    ["SHARD_MANAGER_AUTH_KEY", env.SHARD_MANAGER_AUTH_KEY],
  ] as const;

  for (const [name, raw] of serviceKeys) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    if (!isStrongSecret(trimmed)) {
      throw new Error(`프로덕션에서 ${name}가 너무 약해요 (${MIN_PRODUCTION_KEY_LENGTH}자 이상의 무작위 키가 필요해요).`);
    }
  }
}
