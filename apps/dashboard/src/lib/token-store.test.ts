import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
	db: {
		userToken: {
			findUnique: vi.fn(),
			update: vi.fn(),
			updateMany: vi.fn(),
			upsert: vi.fn(),
			deleteMany: vi.fn(),
		},
	},
}));
vi.mock("@/lib/discord-token", () => ({
	requestDiscordToken: vi.fn(),
	revokeDiscordToken: vi.fn(async () => true),
}));
vi.mock("@/lib/redis", () => ({
	isRedisEnabled: vi.fn(),
	randomLockToken: vi.fn(() => "lock-a"),
	redisSetNx: vi.fn(),
	redisCompareAndDel: vi.fn(),
	redisGet: vi.fn(),
	redisSet: vi.fn(),
}));

import { db } from "@/lib/db";
import { requestDiscordToken, revokeDiscordToken } from "@/lib/discord-token";
import { isRedisEnabled, redisCompareAndDel, redisSetNx } from "@/lib/redis";

import { assertTokenEncryptionKey, decryptToken, encryptToken, ensureFreshToken, readTokenSet, revokeAndDeleteTokenSet } from "./token-store";

const USER = "user-token-store";

function tokenRow(opts: { version: number; expiresAtMs: number; accessToken?: string; refreshToken?: string }) {
	return {
		userId: USER,
		accessToken: encryptToken(opts.accessToken ?? "access-current"),
		refreshToken: encryptToken(opts.refreshToken ?? "refresh-current"),
		accessTokenExpiresAt: new Date(opts.expiresAtMs),
		updatedAt: new Date(0),
		version: opts.version,
	};
}

function okDiscordToken() {
	return {
		status: "ok" as const,
		token: {
			access_token: "access-new",
			refresh_token: "refresh-new",
			expires_in: 3600,
		},
	};
}

beforeEach(() => {
	process.env.AUTH_SECRET = "token-store-test-secret";
	vi.mocked(db.userToken.findUnique).mockReset();
	vi.mocked(db.userToken.updateMany).mockReset();
	vi.mocked(db.userToken.upsert).mockReset();
	vi.mocked(db.userToken.deleteMany).mockReset();
	vi.mocked(requestDiscordToken).mockReset();
	vi.mocked(isRedisEnabled).mockReturnValue(false);
	vi.mocked(redisSetNx).mockReset();
	vi.mocked(redisCompareAndDel).mockReset();
});

describe("encryptToken/decryptToken", () => {
	it("round-trip이 성립하고 깨진 복호문은 null을 돌려줘요", () => {
		const enc = encryptToken("hello");
		expect(enc).not.toContain("hello");
		expect(decryptToken(enc)).toBe("hello");
		expect(decryptToken("not:valid:base64")).toBeNull();
	});

	it("키가 없으면 빈 값을 남기지 않고 오류를 내요", () => {
		const saved = process.env.AUTH_SECRET;
		delete process.env.AUTH_SECRET;
		delete process.env.NEXTAUTH_SECRET;
		try {
			expect(() => encryptToken("x")).toThrow();
			expect(decryptToken("x")).toBeNull();
		} finally {
			process.env.AUTH_SECRET = saved;
		}
	});
});

describe("ensureFreshToken", () => {
	it("fresh 토큰은 그대로 ok — Discord/뮤텍스를 건드리지 않아요", async () => {
		const row = tokenRow({ version: 2, expiresAtMs: Date.now() + 3_600_000 });
		vi.mocked(db.userToken.findUnique).mockResolvedValue(row);

		const result = await ensureFreshToken(USER);
		expect(result).toMatchObject({ status: "ok", accessToken: "access-current" });
		expect(requestDiscordToken).not.toHaveBeenCalled();
		expect(redisSetNx).not.toHaveBeenCalled();
	});

	it("행이 없고 legacy도 없으면 invalid예요", async () => {
		vi.mocked(db.userToken.findUnique).mockResolvedValue(null);
		expect(await ensureFreshToken(USER)).toEqual({ status: "invalid" });
	});

	it("legacy가 있으면 백필 후 그 값으로 판정해요", async () => {
		const fresh = tokenRow({ version: 1, expiresAtMs: Date.now() + 3_600_000, accessToken: "access-legacy" });
		vi.mocked(db.userToken.findUnique).mockResolvedValueOnce(null).mockResolvedValue(fresh);

		const result = await ensureFreshToken(USER, {
			refreshToken: "refresh-legacy",
			accessToken: "access-legacy",
			expiresAtMs: Date.now() + 3_600_000,
		});
		expect(result).toMatchObject({ status: "ok", accessToken: "access-legacy" });
		expect(db.userToken.upsert).toHaveBeenCalledWith(
			expect.objectContaining({ update: {} }),
		);
	});

	it("stale이면 fail-open 갱신 — 낙관적 version 증가로 기록해요", async () => {
		const stale = tokenRow({ version: 3, expiresAtMs: Date.now() - 1 });
		vi.mocked(db.userToken.findUnique).mockResolvedValue(stale);
		vi.mocked(requestDiscordToken).mockResolvedValue(okDiscordToken());
		vi.mocked(db.userToken.updateMany).mockResolvedValue({ count: 1 });

		const result = await ensureFreshToken(USER);
		expect(result).toMatchObject({ status: "ok", accessToken: "access-new" });
		expect(db.userToken.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { userId: USER, version: 3 },
				data: expect.objectContaining({ version: { increment: 1 } }),
			}),
		);
	});

	it("낙관적 쓰기 경쟁 패배(count 0)면 승자 토큰을 채택해요", async () => {
		const stale = tokenRow({ version: 1, expiresAtMs: Date.now() - 1 });
		const winner = tokenRow({ version: 2, expiresAtMs: Date.now() + 3_600_000, accessToken: "access-winner" });
		vi.mocked(db.userToken.findUnique)
			.mockResolvedValueOnce(stale)
			.mockResolvedValueOnce(stale)
			.mockResolvedValueOnce(winner);
		vi.mocked(requestDiscordToken).mockResolvedValue(okDiscordToken());
		vi.mocked(db.userToken.updateMany).mockResolvedValue({ count: 0 });

		const result = await ensureFreshToken(USER);
		expect(result).toMatchObject({ status: "ok", accessToken: "access-winner" });
	});

	it("refreshToken 폐기(invalid)에 version이 그대로면 행을 지우고 invalid예요", async () => {
		const stale = tokenRow({ version: 5, expiresAtMs: Date.now() - 1 });
		vi.mocked(db.userToken.findUnique).mockResolvedValue(stale);
		vi.mocked(requestDiscordToken).mockResolvedValue({ status: "invalid" });
		vi.mocked(db.userToken.deleteMany).mockResolvedValue({ count: 1 });

		expect(await ensureFreshToken(USER)).toEqual({ status: "invalid" });
		expect(db.userToken.deleteMany).toHaveBeenCalledWith({ where: { userId: USER } });
	});

	it("폐기 판정이어도 version이 바뀌었으면(경쟁 패배) 승자를 채택해요", async () => {
		const stale = tokenRow({ version: 5, expiresAtMs: Date.now() - 1 });
		const winner = tokenRow({ version: 6, expiresAtMs: Date.now() + 3_600_000, accessToken: "access-winner" });
		vi.mocked(db.userToken.findUnique)
			.mockResolvedValueOnce(stale)
			.mockResolvedValueOnce(stale)
			.mockResolvedValueOnce(winner);
		vi.mocked(requestDiscordToken).mockResolvedValue({ status: "invalid" });

		const result = await ensureFreshToken(USER);
		expect(result).toMatchObject({ status: "ok", accessToken: "access-winner" });
		expect(db.userToken.deleteMany).not.toHaveBeenCalled();
	});

	it("Discord 일시 장애(unavailable)면 토큰을 유지하고 unavailable을 돌려줘요", async () => {
		const stale = tokenRow({ version: 7, expiresAtMs: Date.now() - 1 });
		vi.mocked(db.userToken.findUnique).mockResolvedValue(stale);
		vi.mocked(requestDiscordToken).mockResolvedValue({ status: "unavailable" });

		expect(await ensureFreshToken(USER)).toEqual({ status: "unavailable" });
		expect(db.userToken.deleteMany).not.toHaveBeenCalled();
	});

	it("Redis 뮤텍스 홀더 — 잡은 락으로 갱신하고 마지막에 해제해요", async () => {
		vi.mocked(isRedisEnabled).mockReturnValue(true);
		vi.mocked(redisSetNx).mockResolvedValue(true);
		const stale = tokenRow({ version: 9, expiresAtMs: Date.now() - 1 });
		vi.mocked(db.userToken.findUnique).mockResolvedValue(stale);
		vi.mocked(requestDiscordToken).mockResolvedValue(okDiscordToken());
		vi.mocked(db.userToken.updateMany).mockResolvedValue({ count: 1 });
		vi.mocked(redisCompareAndDel).mockResolvedValue(true);

		const result = await ensureFreshToken(USER);
		expect(result).toMatchObject({ status: "ok", accessToken: "access-new" });
		expect(redisSetNx).toHaveBeenCalledWith("refresh:" + USER, "lock-a", 12_000);
		expect(redisCompareAndDel).toHaveBeenCalledWith("refresh:" + USER, "lock-a");
	});

	it("Redis 뮤텍스 대기자 — 승자가 회전하면 Discord 호출 없이 승자를 채택해요", async () => {
		vi.mocked(isRedisEnabled).mockReturnValue(true);
		vi.mocked(redisSetNx).mockResolvedValue(false);
		const stale = tokenRow({ version: 1, expiresAtMs: Date.now() - 1 });
		const winner = tokenRow({ version: 2, expiresAtMs: Date.now() + 3_600_000, accessToken: "access-winner" });
		vi.mocked(db.userToken.findUnique)
			.mockResolvedValueOnce(stale)
			.mockResolvedValueOnce(winner);

		const result = await ensureFreshToken(USER);
		expect(result).toMatchObject({ status: "ok", accessToken: "access-winner" });
		expect(requestDiscordToken).not.toHaveBeenCalled();
	}, 15_000);
});
describe("TOKEN_ENCRYPTION_KEY (키 회전)", () => {
	const OLD_SECRET = process.env.AUTH_SECRET;
	const NEW_KEY = "dedicated-encryption-key-for-tests";

	afterEach(() => {
		delete process.env.TOKEN_ENCRYPTION_KEY;
		if (OLD_SECRET === undefined) delete process.env.AUTH_SECRET;
		else process.env.AUTH_SECRET = OLD_SECRET;
	});

	it("전용 키가 생기면 세션 시크릿으로 쓴 기존 토큰도 읽을 수 있어요", () => {
		delete process.env.TOKEN_ENCRYPTION_KEY;
		const legacy = encryptToken("refresh-legacy");

		process.env.TOKEN_ENCRYPTION_KEY = NEW_KEY;
		expect(decryptToken(legacy)).toBe("refresh-legacy");
	});

	it("전용 키로 쓴 토큰은 세션 시크릿이 바뀌어도 복호돼요", () => {
		process.env.TOKEN_ENCRYPTION_KEY = NEW_KEY;
		process.env.AUTH_SECRET = "rotated-session-secret";
		const enc = encryptToken("access-after-rotation");
		expect(decryptToken(enc)).toBe("access-after-rotation");
	});

	it("읽은 행이 옛 키로 암호화돼 있으면 전용 키로 다시 암호화해요", async () => {
		delete process.env.TOKEN_ENCRYPTION_KEY;
		const legacyRow = tokenRow({ version: 3, expiresAtMs: Date.now() + 3_600_000 });
		vi.mocked(db.userToken.findUnique).mockResolvedValue(legacyRow);
		vi.mocked(db.userToken.update).mockResolvedValue(legacyRow as never);

		process.env.TOKEN_ENCRYPTION_KEY = NEW_KEY;
		await readTokenSet(USER);

		expect(db.userToken.update).toHaveBeenCalledTimes(1);
		const call = vi.mocked(db.userToken.update).mock.calls[0]![0] as unknown as {
			where: { userId: string; version: number };
			data: { refreshToken: string };
		};
		expect(call.where).toEqual({ userId: USER, version: 3 });
		expect(decryptToken(call.data.refreshToken)).toBe("refresh-current");
	});
});

describe("프로덕션 암호화 키", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env.TOKEN_ENCRYPTION_KEY;
	});

	it("프로덕션에서 전용 키가 없으면 세션 시크릿으로 암호화하지 않아요", () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.spyOn(console, "error").mockImplementation(() => {});
		delete process.env.TOKEN_ENCRYPTION_KEY;
		expect(() => encryptToken("access")).toThrow();
	});

	it("프로덕션에서도 세션 시크릿으로 쓴 옛 토큰은 읽어서 옮길 수 있어요", () => {
		vi.stubEnv("NODE_ENV", "development");
		const legacy = encryptToken("refresh-legacy");
		vi.stubEnv("NODE_ENV", "production");
		process.env.TOKEN_ENCRYPTION_KEY = "dedicated-encryption-key-for-tests";
		expect(decryptToken(legacy)).toBe("refresh-legacy");
	});
});

describe("assertTokenEncryptionKey", () => {
	const strongKey = "a".repeat(32);
	const otherStrongKey = "b".repeat(32);

	it("프로덕션이 아니면 키가 없어도 통과해요", () => {
		expect(() => assertTokenEncryptionKey({ NODE_ENV: "development" })).not.toThrow();
		expect(() => assertTokenEncryptionKey({ NODE_ENV: "test" })).not.toThrow();
	});

	it("프로덕션에서 키가 없거나 32자 미만·플레이스홀더·AUTH_SECRET과 같으면 거부해요", () => {
		expect(() => assertTokenEncryptionKey({ NODE_ENV: "production" })).toThrow("TOKEN_ENCRYPTION_KEY가 필요해요");
		expect(() =>
			assertTokenEncryptionKey({ NODE_ENV: "production", TOKEN_ENCRYPTION_KEY: "short-key" }),
		).toThrow("너무 약해요");
		expect(() =>
			assertTokenEncryptionKey({ NODE_ENV: "production", TOKEN_ENCRYPTION_KEY: "changeme" }),
		).toThrow("너무 약해요");
		expect(() =>
			assertTokenEncryptionKey({ NODE_ENV: "production", TOKEN_ENCRYPTION_KEY: strongKey, AUTH_SECRET: strongKey }),
		).toThrow("AUTH_SECRET과 다른 값");
	});

	it("프로덕션에서 32자 이상의 서로 다른 키면 통과해요", () => {
		expect(() =>
			assertTokenEncryptionKey({ NODE_ENV: "production", TOKEN_ENCRYPTION_KEY: strongKey, AUTH_SECRET: otherStrongKey }),
		).not.toThrow();
	});
});

describe("revokeAndDeleteTokenSet", () => {
	it("Discord에서 두 토큰을 무효화하고 DB 행을 지워요", async () => {
		vi.mocked(db.userToken.findUnique).mockResolvedValue(tokenRow({ version: 1, expiresAtMs: Date.now() + 3_600_000 }));
		vi.mocked(db.userToken.deleteMany).mockResolvedValue({ count: 1 });

		await revokeAndDeleteTokenSet(USER);

		expect(revokeDiscordToken).toHaveBeenCalledWith("refresh-current", "refresh_token");
		expect(revokeDiscordToken).toHaveBeenCalledWith("access-current", "access_token");
		expect(db.userToken.deleteMany).toHaveBeenCalledWith({ where: { userId: USER } });
	});

	it("저장된 토큰이 없어도 삭제는 시도해요", async () => {
		vi.mocked(revokeDiscordToken).mockClear();
		vi.mocked(db.userToken.findUnique).mockResolvedValue(null);
		vi.mocked(db.userToken.deleteMany).mockResolvedValue({ count: 0 });

		await revokeAndDeleteTokenSet(USER);

		expect(revokeDiscordToken).not.toHaveBeenCalled();
		expect(db.userToken.deleteMany).toHaveBeenCalledWith({ where: { userId: USER } });
	});
});
