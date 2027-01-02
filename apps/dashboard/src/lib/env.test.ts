import { afterEach, describe, expect, it } from "vitest";

import {
  assertProductionSecrets,
  getDashboardAdminIdsRaw,
  getDataApiEnv,
  getDatabaseUrl,
  getDiscordOAuthEnv,
  getRedisUrl,
  getSessionSecret,
  getShardManagerEnv,
  getStorageEnv,
  getVoiceServerStatsUrl,
  isPanelLyricsEnabled,
} from "./env";


const touched = new Map<string, string | undefined>();

afterEach(() => {
  for (const [key, value] of touched) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  touched.clear();
});

type EnvKey =
  | "DATA_API_URL"
  | "DATA_API_AUTH_KEY"
  | "AUTH_KEY"
  | "STORAGE_URL"
  | "STORAGE_AUTH_KEY"
  | "SHARD_MANAGER_URL"
  | "SHARD_MANAGER_AUTH_KEY"
  | "LAVALINK_STATS_URL"
  | "DASHBOARD_ADMIN_IDS"
  | "NOTIFIER_PANEL_LYRICS"
  | "REDIS_URL"
  | "DATABASE_URL"
  | "AUTH_SECRET"
  | "NEXTAUTH_SECRET"
  | "DISCORD_CLIENT_ID"
  | "DISCORD_CLIENT_SECRET";

function setEnv(key: EnvKey, value: string | undefined): void {
  if (!touched.has(key)) touched.set(key, process.env[key]);
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

describe("getDataApiEnv — data-api 폴백 체인", () => {
  it("DATA_API_AUTH_KEY 우선, 없으면 AUTH_KEY로 폴백해요 (|| — 빈 문자열도 폴백)", () => {
    setEnv("DATA_API_AUTH_KEY", "primary");
    setEnv("AUTH_KEY", "shared");
    expect(getDataApiEnv().authKey).toBe("primary");

    setEnv("DATA_API_AUTH_KEY", "");
    expect(getDataApiEnv().authKey).toBe("shared");

    setEnv("DATA_API_AUTH_KEY", undefined);
    expect(getDataApiEnv().authKey).toBe("shared");
  });

  it("둘 다 없으면 빈 문자열 (호출부가 스킵을 결정해요 — fail-open)", () => {
    setEnv("DATA_API_AUTH_KEY", undefined);
    setEnv("AUTH_KEY", undefined);
    expect(getDataApiEnv().authKey).toBe("");
  });

  it("URL 미설정 시 기본값 http://localhost:3002, 설정 시 그대로 써요 (트림 없음 — 기존 동작 유지)", () => {
    setEnv("DATA_API_URL", undefined);
    expect(getDataApiEnv().url).toBe("http://localhost:3002");

    setEnv("DATA_API_URL", "http://data-api:3002");
    expect(getDataApiEnv().url).toBe("http://data-api:3002");
  });

  it("호출 시점마다 다시 읽어요 — 런타임 변경이 즉시 반영된다", () => {
    setEnv("DATA_API_AUTH_KEY", "first");
    expect(getDataApiEnv().authKey).toBe("first");
    setEnv("DATA_API_AUTH_KEY", "second");
    expect(getDataApiEnv().authKey).toBe("second");
  });
});

describe("getStorageEnv — storage 폴백 체인", () => {
  it("STORAGE_AUTH_KEY 우선, 없으면 AUTH_KEY 폴백, 둘 다 없으면 빈 문자열", () => {
    setEnv("STORAGE_AUTH_KEY", "storage-key");
    setEnv("AUTH_KEY", "shared");
    expect(getStorageEnv().authKey).toBe("storage-key");

    setEnv("STORAGE_AUTH_KEY", undefined);
    expect(getStorageEnv().authKey).toBe("shared");

    setEnv("AUTH_KEY", undefined);
    expect(getStorageEnv().authKey).toBe("");
  });

  it("URL 미설정 시 기본값 http://localhost:3003", () => {
    setEnv("STORAGE_URL", undefined);
    expect(getStorageEnv().url).toBe("http://localhost:3003");
  });
});

describe("getShardManagerEnv — 인증 키 폴백 없음(기본 키 금지 계약)", () => {
  it("SHARD_MANAGER_AUTH_KEY는 원문 그대로, 폴백하지 않아요", () => {
    setEnv("SHARD_MANAGER_AUTH_KEY", "shard-key");
    setEnv("AUTH_KEY", "shared-should-not-leak");
    expect(getShardManagerEnv().authKey).toBe("shard-key");

    setEnv("SHARD_MANAGER_AUTH_KEY", undefined);
    expect(getShardManagerEnv().authKey).toBeUndefined();
  });

  it("URL 미설정 시 기본값 http://localhost:3001", () => {
    setEnv("SHARD_MANAGER_URL", undefined);
    expect(getShardManagerEnv().url).toBe("http://localhost:3001");
  });
});

describe("기타 accessor 기본값·폴백", () => {
  it("LAVALINK_STATS_URL 미설정 시 기본 통계 서버 주소", () => {
    setEnv("LAVALINK_STATS_URL", undefined);
    expect(getVoiceServerStatsUrl()).toBe("https://lavalink.siru.life");
  });

  it("DASHBOARD_ADMIN_IDS는 공백만 trim한 원문 (파싱·차단은 admin-ids 소유)", () => {
    setEnv("DASHBOARD_ADMIN_IDS", "  111 , 222  ");
    expect(getDashboardAdminIdsRaw()).toBe("111 , 222");

    setEnv("DASHBOARD_ADMIN_IDS", undefined);
    expect(getDashboardAdminIdsRaw()).toBe("");
  });

  it("NOTIFIER_PANEL_LYRICS는 기본 켜짐이고 false일 때만 꺼요", () => {
    for (const [raw, enabled] of [[undefined, true], ["", true], ["1", true], [" TRUE ", true], ["false", false], [" FALSE ", false]] as const) {
      setEnv("NOTIFIER_PANEL_LYRICS", raw);
      expect(isPanelLyricsEnabled()).toBe(enabled);
    }
  });

  it("AUTH_SECRET 우선, 없으면 NEXTAUTH_SECRET 폴백 (?? — 빈 문자열은 폴백 안 함)", () => {
    setEnv("AUTH_SECRET", "sec");
    setEnv("NEXTAUTH_SECRET", "legacy");
    expect(getSessionSecret()).toBe("sec");

    setEnv("AUTH_SECRET", "");
    expect(getSessionSecret()).toBe("");

    setEnv("AUTH_SECRET", undefined);
    expect(getSessionSecret()).toBe("legacy");

    setEnv("NEXTAUTH_SECRET", undefined);
    expect(getSessionSecret()).toBeUndefined();
  });

  it("Redis·DB URL은 미설정이면 undefined (메모리/지연 연결 폴백)", () => {
    setEnv("REDIS_URL", undefined);
    setEnv("DATABASE_URL", undefined);
    expect(getRedisUrl()).toBeUndefined();
    expect(getDatabaseUrl()).toBeUndefined();

    setEnv("REDIS_URL", "redis://localhost:6379");
    expect(getRedisUrl()).toBe("redis://localhost:6379");
  });

  it("Discord OAuth 자격은 둘 다 optional", () => {
    setEnv("DISCORD_CLIENT_ID", undefined);
    setEnv("DISCORD_CLIENT_SECRET", undefined);
    expect(getDiscordOAuthEnv()).toEqual({ clientId: undefined, clientSecret: undefined });

    setEnv("DISCORD_CLIENT_ID", "cid");
    expect(getDiscordOAuthEnv().clientId).toBe("cid");
  });
});

describe("assertProductionSecrets", () => {
  const STRONG_KEY = "a".repeat(32);

  it("skips validation outside production and during phase-production-build", () => {
    expect(() => assertProductionSecrets({ NODE_ENV: "development" })).not.toThrow();
    expect(() =>
      assertProductionSecrets({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" }),
    ).not.toThrow();
  });

  it("rejects missing, short, or placeholder AUTH_SECRET in production", () => {
    expect(() => assertProductionSecrets({ NODE_ENV: "production" })).toThrow(/AUTH_SECRET/);
    expect(() => assertProductionSecrets({ NODE_ENV: "production", AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
    expect(() => assertProductionSecrets({ NODE_ENV: "production", AUTH_SECRET: "youshallnotpass" })).toThrow(/AUTH_SECRET/);
  });

  it("rejects weak configured service keys in production", () => {
    expect(() =>
      assertProductionSecrets({
        NODE_ENV: "production",
        AUTH_SECRET: STRONG_KEY,
        SHARD_MANAGER_AUTH_KEY: "youshallnotpass",
      }),
    ).toThrow(/SHARD_MANAGER_AUTH_KEY/);
    expect(() =>
      assertProductionSecrets({
        NODE_ENV: "production",
        AUTH_SECRET: STRONG_KEY,
        DATA_API_AUTH_KEY: "too-short",
      }),
    ).toThrow(/DATA_API_AUTH_KEY/);
  });

  it("accepts strong AUTH_SECRET and strong optional service keys in production", () => {
    expect(() =>
      assertProductionSecrets({
        NODE_ENV: "production",
        AUTH_SECRET: STRONG_KEY,
        DATA_API_AUTH_KEY: "b".repeat(32),
        STORAGE_AUTH_KEY: "c".repeat(32),
      }),
    ).not.toThrow();
  });
});
