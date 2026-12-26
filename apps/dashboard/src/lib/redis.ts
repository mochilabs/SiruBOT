import { createClient, type RedisClientType } from "@redis/client";
import { randomBytes } from "node:crypto";

import { getRedisUrl } from "@/lib/env";

const KEY_PREFIX = "sirubot:dashboard:";
const CONNECT_TIMEOUT_MS = 1_500;

type RedisState = {
	client: RedisClientType | null;
	connecting: Promise<RedisClientType | null> | null;
};

const globalStore = globalThis as unknown as { __sirubotDashboardRedis?: RedisState };

if (!globalStore.__sirubotDashboardRedis) {
	globalStore.__sirubotDashboardRedis = { client: null, connecting: null };
}
const state = globalStore.__sirubotDashboardRedis;

export function isRedisEnabled(): boolean {
	return Boolean(getRedisUrl());
}

function k(key: string): string {
	return KEY_PREFIX + key;
}

// One client for the process: node-redis keeps reconnecting on its own, so a slow or dead
// Redis must never make us open another one.
function createSharedClient(): RedisClientType {
	const client = createClient({ url: getRedisUrl() }) as RedisClientType;
	client.on("error", () => {});
	state.client = client;
	const connecting = client.connect().then(
		() => client,
		() => {
			client.destroy();
			if (state.client === client) state.client = null;
			return null;
		},
	);
	state.connecting = connecting;
	void connecting.finally(() => {
		if (state.connecting === connecting) state.connecting = null;
	});
	return client;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<T>((resolve) => {
		timer = setTimeout(() => resolve(fallback), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function getClient(): Promise<RedisClientType | null> {
	if (!isRedisEnabled()) return Promise.resolve(null);
	const client = state.client ?? createSharedClient();
	if (client.isReady) return Promise.resolve(client);
	// After the first connect, a not-ready client is reconnecting in the background: skip Redis for now.
	if (!state.connecting) return Promise.resolve(null);
	return withTimeout(state.connecting, CONNECT_TIMEOUT_MS, null);
}

async function ready(): Promise<RedisClientType | null> {
	try {
		return await getClient();
	} catch {
		return null;
	}
}

export async function redisGet(key: string): Promise<string | null> {
	const client = await ready();
	if (!client) return null;
	try {
		return await client.get(k(key));
	} catch {
		return null;
	}
}

export async function redisSet(key: string, value: string, ttlMs?: number): Promise<boolean> {
	const client = await ready();
	if (!client) return false;
	try {
		if (ttlMs === undefined) {
			await client.set(k(key), value);
		} else {
			await client.set(k(key), value, { expiration: { type: "PX", value: ttlMs } });
		}
		return true;
	} catch {
		return false;
	}
}

export async function redisSetNx(key: string, value: string, ttlMs: number): Promise<boolean> {
	const client = await ready();
	if (!client) return false;
	try {
		const reply = await client.set(k(key), value, { NX: true, expiration: { type: "PX", value: ttlMs } });
		return reply === "OK";
	} catch {
		return false;
	}
}

export async function redisCompareAndDel(key: string, expected: string): Promise<boolean> {
	const client = await ready();
	if (!client) return false;
	try {
		const reply = await client.eval(
			"if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
			{ keys: [k(key)], arguments: [expected] },
		);
		return Number(reply) === 1;
	} catch {
		return false;
	}
}

export async function redisEval<T>(script: string, keys: string[], args: (string | number)[]): Promise<T | null> {
	const client = await ready();
	if (!client) return null;
	try {
		return (await client.eval(script, { keys: keys.map(k), arguments: args.map(String) })) as unknown as T;
	} catch {
		return null;
	}
}

export function randomLockToken(): string {
	return randomBytes(16).toString("hex");
}
