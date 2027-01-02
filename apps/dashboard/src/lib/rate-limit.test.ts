import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/redis", () => ({
	isRedisEnabled: vi.fn(),
	redisEval: vi.fn(),
}));

import { isRedisEnabled, redisEval } from "@/lib/redis";

import { guardRateLimit, PUBLIC_RATE, publicReadLimit, rateKey, READ_RATE } from "./rate-limit";

let seq = 0;
const freshKey = (action: string) => `test:${action}:${++seq}`;

describe("publicReadLimit", () => {
	afterEach(() => vi.unstubAllEnvs());

	const subjectFor = (headers: Record<string, string>) => publicReadLimit(undefined, new Headers(headers)).subject;

	it("프록시 헤더를 지정하지 않으면 비로그인 요청은 헤더와 무관하게 한 버킷이에요", () => {
		expect(subjectFor({})).toBe("anonymous");
		expect(subjectFor({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" })).toBe("anonymous");
		expect(publicReadLimit(undefined, new Headers()).rule).toBe(PUBLIC_RATE);
	});

	it("지정한 헤더의 IP로 나누고 다른 헤더는 믿지 않아요", () => {
		vi.stubEnv("CLIENT_IP_HEADER", "X-Real-IP");
		expect(subjectFor({ "x-real-ip": "1.1.1.1" })).toBe("ip:1.1.1.1");
		expect(subjectFor({ "x-real-ip": "2.2.2.2" })).toBe("ip:2.2.2.2");
		expect(subjectFor({ "x-forwarded-for": "3.3.3.3" })).toBe("anonymous");
	});

	it("IP가 아닌 값은 새 버킷을 만들지 못해요", () => {
		vi.stubEnv("CLIENT_IP_HEADER", "X-Real-IP");
		for (const value of ["", "abc", "1.1.1.1, 2.2.2.2", "1.1.1.1:80"]) expect(subjectFor({ "x-real-ip": value })).toBe("anonymous");
	});

	it("IPv6는 /64로 묶어요", () => {
		vi.stubEnv("CLIENT_IP_HEADER", "X-Real-IP");
		const network = subjectFor({ "x-real-ip": "2001:db8:1:2::1" });
		expect(network).toBe("ip:2001:db8:1:2");
		expect(subjectFor({ "x-real-ip": "2001:0db8:0001:0002:ffff:ffff:ffff:ffff" })).toBe(network);
		expect(subjectFor({ "x-real-ip": "2001:db8:1:3::1" })).not.toBe(network);
		expect(subjectFor({ "x-real-ip": "2001:db8::1" })).toBe("ip:2001:db8:0:0");
	});

	it("로그인 사용자는 userId 버킷에 READ_RATE가 적용돼요", () => {
		const limit = publicReadLimit("123456789012345678", new Headers());
		expect(limit.subject).toBe("123456789012345678");
		expect(limit.rule).toBe(READ_RATE);
	});
});

describe("guardRateLimit — 인메모리 슬라이딩 윈도우", () => {
	beforeEach(() => {
		vi.mocked(isRedisEnabled).mockReturnValue(false);
	});

	it("한도 이내 요청은 null(허용)을 돌려줘요", async () => {
		const key = freshKey("allow");
		const rule = { limit: 3, windowMs: 60_000 };
		expect(await guardRateLimit(key, rule)).toBeNull();
		expect(await guardRateLimit(key, rule)).toBeNull();
		expect(await guardRateLimit(key, rule)).toBeNull();
	});

	it("한도를 넘으면 429 + Retry-After로 차단해요", async () => {
		const key = freshKey("block");
		const rule = { limit: 2, windowMs: 60_000 };
		expect(await guardRateLimit(key, rule)).toBeNull();
		expect(await guardRateLimit(key, rule)).toBeNull();

		const blocked = await guardRateLimit(key, rule);
		expect(blocked).not.toBeNull();
		expect(blocked!.status).toBe(429);
		await expect(blocked!.json()).resolves.toEqual({
			error: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
		});
		expect(Number(blocked!.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
	});

	it("윈도우가 지나면 같은 키를 다시 허용해요", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const key = freshKey("window");
			const rule = { limit: 1, windowMs: 60_000 };
			expect(await guardRateLimit(key, rule)).toBeNull();
			expect(await guardRateLimit(key, rule)).not.toBeNull();

			vi.setSystemTime(Date.now() + 60_001);
			expect(await guardRateLimit(key, rule)).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it("키가 다르면 한도가 서로 격리돼요", async () => {
		const rule = { limit: 1, windowMs: 60_000 };
		expect(await guardRateLimit(freshKey("iso-a"), rule)).toBeNull();
		expect(await guardRateLimit(freshKey("iso-b"), rule)).toBeNull();
	});

	it("rateKey는 null/undefined 조각을 '-'으로 채워요", () => {
		expect(rateKey("a", undefined, "b", null)).toBe("a:-:b:-");
	});
});

describe("guardRateLimit — Redis 분산 윈도우", () => {
	beforeEach(() => {
		vi.mocked(isRedisEnabled).mockReturnValue(true);
	});

	it("Redis 결과가 허용(1)이면 null, 차단(0)이면 429를 돌려줘요", async () => {
		vi.mocked(redisEval).mockResolvedValue([1, 0]);
		expect(await guardRateLimit(freshKey("redis-ok"), { limit: 12, windowMs: 60_000 })).toBeNull();

		vi.mocked(redisEval).mockResolvedValue([0, 5_000]);
		const blocked = await guardRateLimit(freshKey("redis-block"), { limit: 12, windowMs: 60_000 });
		expect(blocked).not.toBeNull();
		expect(blocked!.status).toBe(429);
		expect(blocked!.headers.get("Retry-After")).toBe("5");
	});

	it("Redis 장애(null) 시 인메모리 한도로 폴백하고 경고 로그는 쿨다운 내 1회만 남겨요", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(1_000_000);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		try {
			vi.mocked(redisEval).mockResolvedValue(null);
			const key = freshKey("fail-fallback");
			expect(await guardRateLimit(key, { limit: 1, windowMs: 60_000 })).toBeNull();
			const blocked = await guardRateLimit(key, { limit: 1, windowMs: 60_000 });
			expect(blocked?.status).toBe(429);
			expect(warn).toHaveBeenCalledTimes(1);

			vi.setSystemTime(1_061_000);
			expect(await guardRateLimit(key, { limit: 1, windowMs: 60_000 })).toBeNull();
			expect(warn).toHaveBeenCalledTimes(2);
		} finally {
			warn.mockRestore();
			vi.useRealTimers();
		}
	});
});