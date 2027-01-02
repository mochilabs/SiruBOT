import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSocket } from '@fastify/websocket';
import { SHARD_ASSIGNMENTS_META_FIELD, releaseShardAssignments } from '@sirubot/shardclient/assignments';
import { LEDGER_TRUST_MS, ShardLedger, type LedgerRedis } from './shardLedger.ts';
import { ShardRegistry } from './shardRegistry.ts';
import type { DiscordNotifier } from '../utils/discordNotifier.ts';

const HANDOVER_MS = 90_000;
const notifier = new Proxy({}, { get: () => async () => {} }) as DiscordNotifier;

/** Runs the two scripts in JS. The Lua itself is covered by the run against a real Redis described in the PR. */
class FakeRedis implements LedgerRedis {
	public fields = new Map<string, string>();
	public online = true;

	public async hGetAll() {
		return Object.fromEntries(this.fields);
	}

	public async hSet(_key: string, fields: Record<string, string>) {
		for (const [field, value] of Object.entries(fields)) this.fields.set(field, value);
	}

	public async eval(script: string, { arguments: args }: { arguments: string[] }) {
		if (script.includes('HDEL')) {
			const [instanceId, ...ids] = args;
			for (const id of ids) {
				const raw = this.fields.get(id);
				if (raw && JSON.parse(raw).instanceId === instanceId) this.fields.delete(id);
			}
			return ids.length;
		}
		const rows = Array.from({ length: args.length / 3 }, (_, i) => args.slice(i * 3, i * 3 + 3));
		if (rows.some(([id, expected, next]) => ![undefined, expected, next].includes(this.fields.get(id)))) return 0;
		for (const [id, , next] of rows) this.fields.set(id, next);
		return 1;
	}
}

describe('ShardLedger', () => {
	let redis: FakeRedis;
	const running: Array<{ registry: ShardRegistry; ledger: ShardLedger }> = [];

	beforeEach(() => {
		vi.useFakeTimers();
		redis = new FakeRedis();
	});

	afterEach(async () => {
		for (const { registry, ledger } of running.splice(0)) {
			registry.destroy();
			await ledger.stop();
		}
		vi.useRealTimers();
	});

	async function startManager(shardCount = 2) {
		const registry = new ShardRegistry(shardCount, 2, notifier, { allocationGraceMs: HANDOVER_MS, handoverMs: HANDOVER_MS });
		const ledger = new ShardLedger(registry, {
			getRedis: () => (redis.online ? redis : null),
			handoverMs: HANDOVER_MS,
			graceMs: HANDOVER_MS
		});
		running.push({ registry, ledger });
		await ledger.start();

		const identify = async (instanceId: string, claim?: number[]) => {
			const shardIds = claim ? registry.claimShards(instanceId, claim, instanceId) : registry.allocateShardIds();
			if (!shardIds) return null;
			registry.register(instanceId, shardIds, { readyState: 1, close() {} } as unknown as WebSocket, undefined, { instanceId });
			if (await ledger.record(shardIds, registry.getAssignments().get(shardIds[0])!)) return shardIds;
			registry.release(instanceId, true);
			return null;
		};
		return { registry, ledger, identify };
	}

	/** A manager whose own grace is over, so its record counts as complete. */
	async function startSettledManager() {
		const manager = await startManager();
		await vi.advanceTimersByTimeAsync(HANDOVER_MS + 15_000);
		return manager;
	}

	it('waits out the grace period without a record, then hands shards out', async () => {
		const { identify } = await startManager();
		expect(await identify('a')).toBeNull();
		expect(redis.fields.has(SHARD_ASSIGNMENTS_META_FIELD)).toBe(false);
		await vi.advanceTimersByTimeAsync(HANDOVER_MS);
		expect(await identify('a')).toEqual([0, 1]);
		expect([...redis.fields.keys()]).toEqual(expect.arrayContaining(['0', '1', SHARD_ASSIGNMENTS_META_FIELD]));
	});

	it('hands out shards at once after a restart when the bot had released them', async () => {
		const old = await startSettledManager();
		await old.identify('a');
		await old.ledger.stop();
		await releaseShardAssignments(redis, 'a', [0, 1]);

		expect(await (await startManager()).identify('b')).toEqual([0, 1]);
	});

	it('keeps the shards of a running bot across a restart and lets that bot take them back', async () => {
		const old = await startSettledManager();
		await old.identify('a');
		await old.ledger.stop();

		const next = await startManager();
		expect(await next.identify('b')).toBeNull();
		expect(await next.identify('a', [0, 1])).toEqual([0, 1]);
		for (let elapsed = 0; elapsed < HANDOVER_MS * 2; elapsed += 30_000) {
			next.registry.heartbeat('a');
			await vi.advanceTimersByTimeAsync(30_000);
		}
		expect(await next.identify('b')).toBeNull();
	});

	it('does not treat the sockets it closes while stopping as released shards', async () => {
		const old = await startSettledManager();
		await old.identify('a');
		await old.ledger.stop();
		await old.ledger.release('a', [0, 1]);

		expect(await (await startManager()).identify('b')).toBeNull();
	});

	it('frees a held shard when the bot releases it in Redis after the restart', async () => {
		const old = await startSettledManager();
		await old.identify('a');
		await old.ledger.stop();

		const next = await startManager();
		await releaseShardAssignments(redis, 'a', [0, 1]);
		await vi.advanceTimersByTimeAsync(15_000);
		expect(await next.identify('b')).toEqual([0, 1]);
	});

	it('gives a crashed bot’s shards away only after the handover time', async () => {
		const old = await startSettledManager();
		await old.identify('a');
		await old.ledger.stop();

		const next = await startManager();
		await vi.advanceTimersByTimeAsync(HANDOVER_MS - 1_000);
		expect(await next.identify('b')).toBeNull();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(await next.identify('b')).toEqual([0, 1]);
	});

	it.each([
		['is older than the trust time', async () => void (await vi.advanceTimersByTimeAsync(LEDGER_TRUST_MS)), 2],
		['was written for another shard count', async () => {}, 4],
		['is gone', async () => redis.fields.clear(), 2],
		['cannot be read', async () => void (redis.online = false), 2]
	])('falls back to the grace period when the record %s', async (_name, prepare, shardCount) => {
		const old = await startSettledManager();
		await old.ledger.stop();
		await prepare();
		expect(await (await startManager(shardCount)).identify('b')).toBeNull();
	});

	it('holds new shards back while Redis is down until a restarted manager would no longer trust the old record', async () => {
		const { identify } = await startSettledManager();
		redis.online = false;
		expect(await identify('a')).toBeNull();
		await vi.advanceTimersByTimeAsync(LEDGER_TRUST_MS);
		expect(await identify('a')).toEqual([0, 1]);

		redis.online = true;
		await vi.advanceTimersByTimeAsync(15_000);
		expect(await (await startManager()).identify('b')).toBeNull();
	});

	it('writes the shards of running bots again after Redis loses its data', async () => {
		const { identify } = await startSettledManager();
		await identify('a');
		redis.fields.clear();
		await vi.advanceTimersByTimeAsync(15_000);
		expect(await (await startManager()).identify('b')).toBeNull();
	});

	it('never gives out a shard that another manager assigned meanwhile', async () => {
		const old = await startSettledManager();
		const next = await startManager();
		expect(await next.identify('b')).toEqual([0, 1]);
		expect(await old.identify('c')).toBeNull();
		await vi.advanceTimersByTimeAsync(15_000);
		expect(await old.identify('c')).toBeNull();
	});

	it('reuses a shard that was released and assigned again', async () => {
		const { registry, ledger, identify } = await startSettledManager();
		for (const id of ['a', 'b', 'c']) {
			expect(await identify(id)).toEqual([0, 1]);
			await vi.advanceTimersByTimeAsync(20_000);
			registry.release(id, true);
			await ledger.release(id, [0, 1]);
		}
	});

	it('coalesces concurrent sync calls via single-flight serialization', async () => {
		const { registry, ledger, identify } = await startSettledManager();
		await identify('a');

		let resolveRead!: (value: Record<string, string>) => void;
		let readCount = 0;
		const origHGetAll = redis.hGetAll.bind(redis);
		redis.hGetAll = () => {
			readCount++;
			return new Promise((resolve) => {
				resolveRead = resolve;
			});
		};

		try {
			await vi.advanceTimersByTimeAsync(15_000);
			expect(readCount).toBe(1);

			redis.fields.set('0', JSON.stringify({ instanceId: 'other', handoverMs: HANDOVER_MS }));
			const recordPromise = ledger.record([0], { instanceId: 'b', handoverMs: HANDOVER_MS });
			await vi.advanceTimersByTimeAsync(0);
			expect(await recordPromise).toBe(false);

			// 진행 중에 요청된 동기화는 새로 읽지 않고 진행 중인 읽기에 합쳐져요.
			const syncFn = (ledger as unknown as { sync: () => Promise<void> }).sync.bind(ledger);
			const coalescedPromise = syncFn();
			expect(readCount).toBe(1);

			// 진행 중인 읽기가 끝나면 그 사이의 변경을 놓치지 않으려고 한 번 더 읽어요.
			redis.hGetAll = () => {
				readCount++;
				return origHGetAll();
			};
			const snapshot = await origHGetAll();
			resolveRead(snapshot);
			await coalescedPromise;
			await vi.waitFor(() => expect(readCount).toBe(2));

			await ledger.stop();
			expect(readCount).toBe(3);
			expect(registry.getAssignments().size).toBeGreaterThan(0);
		} finally {
			resolveRead?.({});
			redis.hGetAll = origHGetAll;
		}
	});

	it('waits for an in-flight sync to finish before stop runs its final sync', async () => {
		const { ledger } = await startSettledManager();

		let activeReads = 0;
		let maxConcurrentReads = 0;
		let releaseFirstRead!: () => void;
		const origHGetAll = redis.hGetAll.bind(redis);
		let callIndex = 0;

		redis.hGetAll = async () => {
			callIndex++;
			activeReads++;
			maxConcurrentReads = Math.max(maxConcurrentReads, activeReads);
			try {
				if (callIndex === 1) {
					await new Promise<void>((resolve) => {
						releaseFirstRead = resolve;
					});
				}
				return await origHGetAll();
			} finally {
				activeReads--;
			}
		};

		await vi.advanceTimersByTimeAsync(15_000);
		expect(activeReads).toBe(1);

		let stopFinished = false;
		const stopPromise = ledger.stop().then(() => {
			stopFinished = true;
		});
		await vi.advanceTimersByTimeAsync(0);

		expect(stopFinished).toBe(false);
		expect(maxConcurrentReads).toBe(1);

		releaseFirstRead();
		await stopPromise;
		expect(stopFinished).toBe(true);
		expect(callIndex).toBe(2);
		expect(maxConcurrentReads).toBe(1);
	});
});
