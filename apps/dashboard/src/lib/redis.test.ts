import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));

vi.mock("@redis/client", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/env", () => ({ getRedisUrl: () => "redis://localhost:6379" }));

type FakeClient = {
	isReady: boolean;
	on: ReturnType<typeof vi.fn>;
	connect: ReturnType<typeof vi.fn>;
	destroy: ReturnType<typeof vi.fn>;
	get: ReturnType<typeof vi.fn>;
	resolveConnect: () => void;
	rejectConnect: () => void;
};

function fakeClient(): FakeClient {
	let resolveConnect = () => {};
	let rejectConnect = () => {};
	const client: FakeClient = {
		isReady: false,
		on: vi.fn(),
		connect: vi.fn(
			() =>
				new Promise<void>((resolve, reject) => {
					resolveConnect = () => {
						client.isReady = true;
						resolve();
					};
					rejectConnect = () => reject(new Error("terminated"));
				}),
		),
		destroy: vi.fn(),
		get: vi.fn(async () => "value"),
		resolveConnect: () => resolveConnect(),
		rejectConnect: () => rejectConnect(),
	};
	return client;
}

async function loadRedis() {
	delete (globalThis as { __sirubotDashboardRedis?: unknown }).__sirubotDashboardRedis;
	vi.resetModules();
	return import("./redis");
}

describe("dashboard redis client", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mocks.createClient.mockReset();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("연결이 늦어 타임아웃돼도 새 클라이언트를 또 만들지 않는다", async () => {
		const client = fakeClient();
		mocks.createClient.mockReturnValue(client);
		const redis = await loadRedis();

		const first = redis.redisGet("a");
		await vi.advanceTimersByTimeAsync(1_500);
		await expect(first).resolves.toBeNull();

		const second = redis.redisGet("b");
		await vi.advanceTimersByTimeAsync(1_500);
		await expect(second).resolves.toBeNull();

		expect(mocks.createClient).toHaveBeenCalledTimes(1);
		expect(client.destroy).not.toHaveBeenCalled();

		client.resolveConnect();
		await expect(redis.redisGet("c")).resolves.toBe("value");
		expect(mocks.createClient).toHaveBeenCalledTimes(1);
	});

	it("준비됐던 클라이언트가 끊기면 기다리지 않고 Redis 없이 처리하며 재연결을 맡긴다", async () => {
		const client = fakeClient();
		mocks.createClient.mockReturnValue(client);
		const redis = await loadRedis();

		const first = redis.redisGet("a");
		client.resolveConnect();
		await expect(first).resolves.toBe("value");

		client.isReady = false;
		await expect(redis.redisGet("b")).resolves.toBeNull();
		expect(mocks.createClient).toHaveBeenCalledTimes(1);
	});

	it("재연결이 포기되면 클라이언트를 닫고 다음 호출에서 새로 만든다", async () => {
		const dead = fakeClient();
		const next = fakeClient();
		mocks.createClient.mockReturnValueOnce(dead).mockReturnValueOnce(next);
		const redis = await loadRedis();

		const first = redis.redisGet("a");
		dead.rejectConnect();
		await expect(first).resolves.toBeNull();
		expect(dead.destroy).toHaveBeenCalledTimes(1);

		const second = redis.redisGet("b");
		next.resolveConnect();
		await expect(second).resolves.toBe("value");
		expect(mocks.createClient).toHaveBeenCalledTimes(2);
	});
});
