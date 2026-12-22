import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSocket } from '@fastify/websocket';
import { DEFAULT_SHARD_HANDOVER_MS } from '@sirubot/shardclient/ws-types';
import { ShardRegistry, HEARTBEAT_TIMEOUT_MS, type ShardRegistryOptions } from './shardRegistry.ts';
import type { DiscordNotifier } from '../utils/discordNotifier.ts';

function createNotifierStub() {
	return {
		allShardsReady: vi.fn<(shardCount: number) => Promise<void>>().mockResolvedValue(undefined),
		shardHeartbeatTimeout: vi.fn<(wsId: string, shardIds: number[], hostname?: string) => Promise<void>>().mockResolvedValue(undefined)
	};
}

function fakeSocket(readyState = 1): WebSocket {
	return { send: vi.fn(), close: vi.fn(), readyState } as unknown as WebSocket;
}

describe('ShardRegistry', () => {
	let notifier: ReturnType<typeof createNotifierStub>;
	let registries: ShardRegistry[];

	function makeRegistry(shardCount: number, shardsPerProcess = 5, options: ShardRegistryOptions = {}): ShardRegistry {
		const registry = new ShardRegistry(shardCount, shardsPerProcess, notifier as unknown as DiscordNotifier, options);
		registries.push(registry);
		return registry;
	}

	function registerProcess(registry: ShardRegistry, wsId: string, shardIds: number[]): WebSocket {
		const socket = fakeSocket();
		registry.register(wsId, shardIds, socket, `host-${wsId}`);
		return socket;
	}

	beforeEach(() => {
		notifier = createNotifierStub();
		registries = [];
	});

	afterEach(() => {
		for (const registry of registries) registry.destroy();
		vi.useRealTimers();
	});

	describe('allocation grace period', () => {
		it('defers new allocation but still allows re-identify claims until the grace ends', () => {
			vi.useFakeTimers();
			const registry = makeRegistry(4, 2, { allocationGraceMs: 40_000 });

			expect(registry.allocateShardIds()).toBeNull();
			expect(registry.claimShards('ws-1', [0, 1])).toEqual([0, 1]);

			vi.advanceTimersByTime(40_000);
			expect(registry.allocateShardIds()).toEqual([2, 3]);
		});
	});

	describe('allocateShardIds', () => {
		it('allocates consecutive batches up to shardsPerProcess', () => {
			const registry = makeRegistry(4, 2);
			expect(registry.allocateShardIds()).toEqual([0, 1]);
			expect(registry.allocateShardIds()).toEqual([2, 3]);
		});

		it('returns null when all shard IDs are allocated', () => {
			const registry = makeRegistry(2, 2);
			expect(registry.allocateShardIds()).toEqual([0, 1]);
			expect(registry.allocateShardIds()).toBeNull();
			expect(registry.allocateShardIds()).toBeNull();
		});

		it('returns a partial batch when fewer than shardsPerProcess remain', () => {
			const registry = makeRegistry(3, 5);
			expect(registry.allocateShardIds()).toEqual([0, 1, 2]);
			expect(registry.allocateShardIds()).toBeNull();
		});

		it('makes released shards available for reallocation', () => {
			const registry = makeRegistry(4, 2);
			const first = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', first);
			registry.release('ws-a', true);

			expect(registry.allocateShardIds()).toEqual([0, 1]);
		});

		it('skips already-allocated IDs in later batches', () => {
			const registry = makeRegistry(4, 1);
			expect(registry.allocateShardIds()).toEqual([0]);
			expect(registry.allocateShardIds()).toEqual([1]);
			expect(registry.allocateShardIds()).toEqual([2]);
			expect(registry.allocateShardIds()).toEqual([3]);
		});
	});

	describe('claimShards (re-identification)', () => {
		it('reserves claimed shard IDs so the next allocation skips them', () => {
			const registry = makeRegistry(4, 2);
			const first = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', first);
			registry.release('ws-a', true);

			expect(registry.claimShards('ws-b', first)).toEqual(first);

			expect(registry.allocateShardIds()).toEqual([2, 3]);
		});

		it('keeps the re-identified process claimable by its original shard IDs', () => {
			const registry = makeRegistry(4, 2);
			const first = registry.allocateShardIds()!;
			registry.claimShards('ws-a', first);

			expect(registry.claimShards('ws-b', first)).toEqual(first);
			registerProcess(registry, 'ws-b', first);
			expect(registry.getProcess('ws-b')?.shardIds).toEqual(first);
			expect(registry.getProcessByShardId(first[0])?.wsId).toBe('ws-b');
		});

		it('rejects non-integer, out-of-range, and duplicate shard IDs', () => {
			const registry = makeRegistry(4, 2);
			expect(registry.claimShards('ws-a', [3.5])).toBeNull();
			expect(registry.claimShards('ws-a', [-1])).toBeNull();
			expect(registry.claimShards('ws-a', [4])).toBeNull();
			expect(registry.claimShards('ws-a', [0, 0])).toBeNull();
			expect(registry.allocateShardIds()).toEqual([0, 1]);
		});

		it('rejects claims for shards held by a live process (이중 점유/탈취 방지)', () => {
			const registry = makeRegistry(4, 2);
			const first = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', first);

			expect(registry.claimShards('ws-b', [first[0]!])).toBeNull();
			expect(registry.getProcessByShardId(first[0]!)?.wsId).toBe('ws-a');
		});

		it('reclaims shards from a disconnected process without double-release', () => {
			const registry = makeRegistry(4, 2);
			const first = registry.allocateShardIds()!;
			registry.register('ws-a', first, fakeSocket(3), 'host-a'); // CLOSED 소켓: close 이벤트가 아직 안 온 상태

			expect(registry.claimShards('ws-b', first)).toEqual(first);
			expect(registry.release('ws-a')).toEqual([]);
			registerProcess(registry, 'ws-b', first);
			expect(registry.getProcessByShardId(first[0]!)?.wsId).toBe('ws-b');
			expect(registry.claimShards('ws-c', [first[0]!])).toBeNull();
		});

		it('reuses IDs left in the allocation set without an owner (유실 할당 자가 치유)', () => {
			const registry = makeRegistry(4, 2);
			expect(registry.claimShards('ws-gone', [0])).toEqual([0]);

			expect(registry.claimShards('ws-b', [0])).toEqual([0]);
			registerProcess(registry, 'ws-b', [0]);
			expect(registry.getProcessByShardId(0)?.wsId).toBe('ws-b');
		});
	});

	describe('release', () => {
		it('returns the released shard IDs and drops the process', () => {
			const registry = makeRegistry(4, 2);
			const first = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', first);

			expect(registry.release('ws-a')).toEqual(first);
			expect(registry.getProcess('ws-a')).toBeUndefined();
		});

		it('returns undefined for an unknown wsId', () => {
			const registry = makeRegistry(4, 2);
			expect(registry.release('ws-ghost')).toBeUndefined();
		});
	});

	describe('heartbeat timeout release', () => {
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
		});

		it('releases the process, closes its socket, and frees its shards', () => {
			const registry = makeRegistry(4, 2);
			const shardIds = registry.allocateShardIds()!;
			const socket = fakeSocket();
			registry.register('ws-a', shardIds, socket, 'host-a');

			vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS + 15_000);

			expect(notifier.shardHeartbeatTimeout).toHaveBeenCalledWith('ws-a', shardIds, 'host-a');
			expect(socket.close).toHaveBeenCalled();
			expect(registry.getProcess('ws-a')).toBeUndefined();

			vi.advanceTimersByTime(DEFAULT_SHARD_HANDOVER_MS);
			expect(registry.allocateShardIds()).toEqual(shardIds);
		});

		it('keeps the process alive while heartbeats keep arriving', () => {
			const registry = makeRegistry(4, 2);
			const shardIds = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', shardIds);

			vi.advanceTimersByTime(30_000);
			registry.heartbeat('ws-a');
			vi.advanceTimersByTime(30_000);

			expect(notifier.shardHeartbeatTimeout).not.toHaveBeenCalled();
			expect(registry.getProcess('ws-a')).toBeDefined();

			vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS + 15_000);
			expect(notifier.shardHeartbeatTimeout).toHaveBeenCalledWith('ws-a', shardIds, 'host-ws-a');
			expect(registry.getProcess('ws-a')).toBeUndefined();
		});
	});

	describe('handover hold', () => {
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
		});

		function lostProcess(selfStopMs?: number) {
			const registry = makeRegistry(2, 2);
			const shardIds = registry.allocateShardIds()!;
			registry.register('ws-a', shardIds, fakeSocket(), 'host-a', { instanceId: 'a', selfStopMs });
			return { registry, shardIds };
		}

		it('keeps lost shards from other processes until the handover time after the last heartbeat', () => {
			const { registry, shardIds } = lostProcess();
			vi.advanceTimersByTime(10_000);
			registry.heartbeat('ws-a');
			vi.advanceTimersByTime(5_000);
			registry.release('ws-a');

			vi.advanceTimersByTime(DEFAULT_SHARD_HANDOVER_MS - 5_000 - 1);
			expect(registry.allocateShardIds()).toBeNull();
			vi.advanceTimersByTime(1);
			expect(registry.allocateShardIds()).toEqual(shardIds);
		});

		it('frees shards at once when the process released them', () => {
			const { registry, shardIds } = lostProcess();
			registry.release('ws-a', true);
			expect(registry.allocateShardIds()).toEqual(shardIds);
		});

		it('lets the process that runs held shards claim them back', () => {
			const { registry, shardIds } = lostProcess();
			registry.release('ws-a');

			expect(registry.claimShards('ws-b', shardIds, 'a')).toEqual(shardIds);
			registerProcess(registry, 'ws-b', shardIds);
			registry.release('ws-b', true);
			expect(registry.allocateShardIds()).toEqual(shardIds);
		});

		it('takes over a half-open registration of the same process only', () => {
			const registry = makeRegistry(2, 2);
			const shardIds = registry.allocateShardIds()!;
			const socket = { ...fakeSocket(), terminate: vi.fn() } as unknown as WebSocket;
			registry.register('ws-a', shardIds, socket, 'host-a', { instanceId: 'a' });

			expect(registry.claimShards('ws-b', shardIds, 'other')).toBeNull();
			expect(registry.claimShards('ws-b', shardIds)).toBeNull();
			expect(registry.claimShards('ws-b', shardIds, 'a')).toEqual(shardIds);
			expect(registry.getProcess('ws-a')).toBeUndefined();
			expect(socket.terminate).toHaveBeenCalled();
			expect(registry.allocateShardIds()).toBeNull();
		});

		it('waits longer for a process that reports a longer self-stop time', () => {
			const { registry, shardIds } = lostProcess(200_000);
			registry.release('ws-a');

			vi.advanceTimersByTime(200_000 + 19_999);
			expect(registry.allocateShardIds()).toBeNull();
			vi.advanceTimersByTime(1);
			expect(registry.allocateShardIds()).toEqual(shardIds);
		});
	});

	describe('checkAllShardsReady edge transition', () => {
		it('notifies once when the last process becomes ready', () => {
			const registry = makeRegistry(4, 2);
			const first = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', first);
			const second = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-b', second);

			registry.updateStatus('ws-a', 'ready');
			expect(notifier.allShardsReady).not.toHaveBeenCalled();

			registry.updateStatus('ws-b', 'ready');
			expect(notifier.allShardsReady).toHaveBeenCalledTimes(1);
			expect(notifier.allShardsReady).toHaveBeenCalledWith(4);
		});

		it('does not re-notify while all shards stay ready', () => {
			const registry = makeRegistry(2, 2);
			const shardIds = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', shardIds);

			registry.updateStatus('ws-a', 'ready');
			registry.updateStatus('ws-a', 'ready');

			expect(notifier.allShardsReady).toHaveBeenCalledTimes(1);
		});

		it('re-notifies after a full not-ready to ready cycle', () => {
			const registry = makeRegistry(2, 2);
			const shardIds = registry.allocateShardIds()!;
			registerProcess(registry, 'ws-a', shardIds);

			registry.updateStatus('ws-a', 'ready');
			expect(notifier.allShardsReady).toHaveBeenCalledTimes(1);

			registry.updateStatus('ws-a', 'connecting');
			expect(notifier.allShardsReady).toHaveBeenCalledTimes(1);

			registry.updateStatus('ws-a', 'ready');
			expect(notifier.allShardsReady).toHaveBeenCalledTimes(2);
		});
	});
});
