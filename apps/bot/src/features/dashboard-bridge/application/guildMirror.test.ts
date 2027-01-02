import { guildMirrorBucketKey } from '@sirubot/utils';
import { createRedisSigning } from '@sirubot/utils/redisEnvelope';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuildMirror, type GuildLists, type GuildMirrorStore } from './guildMirror.ts';

const onShard = (shardId: number, n: number) => String((BigInt(n * 2 + shardId) << 22n) + 1n);
const A = onShard(0, 1);
const B = onShard(0, 2);
const OTHER_SHARD = onShard(1, 1);
const KEY = guildMirrorBucketKey(2, 0, 'channels');

const lists = (name: string): GuildLists => ({ channels: [{ id: '1', name, type: 0, parentId: null, position: 0 }], roles: [] });

function setup() {
	const hashes = new Map<string, Record<string, string>>();
	const state = { up: true };
	const store: GuildMirrorStore = {
		replace: vi.fn(async (key, chunks) => {
			if (!state.up) return false;
			hashes.set(key, Object.assign({}, ...chunks));
			return true;
		}),
		set: vi.fn(async (key, fields) => {
			if (!state.up) return false;
			hashes.set(key, { ...hashes.get(key), ...fields });
			return true;
		}),
		drop: vi.fn(async (keys, field) => {
			if (!state.up) return false;
			for (const key of keys) delete hashes.get(key)?.[field];
			return true;
		}),
		keep: vi.fn(async (keys: readonly string[]) => state.up && keys.every((key) => hashes.has(key))),
		announceShardCount: vi.fn(async () => state.up)
	};
	const guilds = new Map([
		[A, lists('가')],
		[B, lists('나')],
		[OTHER_SHARD, lists('다')]
	]);
	const mirror = new GuildMirror({
		store,
		signing: createRedisSigning(''),
		shardCount: 2,
		getGuildIds: () => guilds.keys(),
		readLists: (guildId) => guilds.get(guildId) ?? null,
		logger: { warn: vi.fn(), debug: vi.fn() }
	});
	const nameOf = (guildId: string) => {
		const raw = hashes.get(KEY)?.[guildId];
		return raw ? JSON.parse(raw).channels[0].name : undefined;
	};
	return { mirror, store, state, guilds, hashes, nameOf };
}

describe('GuildMirror', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('샤드가 준비되면 그 샤드의 서버만 버킷에 써요', async () => {
		const { mirror, hashes } = setup();
		await mirror.syncShard(0);
		expect(Object.keys(hashes.get(KEY)!)).toEqual([A, B]);
	});

	it('바뀐 서버는 바로 지우고 잠시 뒤 새 목록을 써요', async () => {
		const { mirror, guilds, nameOf } = setup();
		await mirror.syncShard(0);
		guilds.set(A, lists('새 이름'));
		mirror.guildChanged(A);
		await vi.advanceTimersByTimeAsync(0);
		expect(nameOf(A)).toBeUndefined();
		expect(nameOf(B)).toBe('나');
		await vi.advanceTimersByTimeAsync(1_000);
		expect(nameOf(A)).toBe('새 이름');
	});

	it('나간 서버는 지운 채로 둬요', async () => {
		const { mirror, guilds, nameOf } = setup();
		await mirror.syncShard(0);
		guilds.delete(A);
		mirror.guildChanged(A);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(nameOf(A)).toBeUndefined();
	});

	it('Redis가 끊긴 동안 놓친 변경은 다음 확인 때 샤드를 다시 써서 맞춰요', async () => {
		const { mirror, state, guilds, nameOf } = setup();
		await mirror.syncShard(0);
		state.up = false;
		guilds.set(A, lists('새 이름'));
		mirror.guildChanged(A);
		await vi.advanceTimersByTimeAsync(1_000);
		state.up = true;
		expect(nameOf(A)).toBe('가');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(nameOf(A)).toBe('새 이름');
	});

	it('이상이 없으면 수명만 늘려요', async () => {
		const { mirror, store } = setup();
		await mirror.syncShard(0);
		vi.mocked(store.replace).mockClear();
		await mirror.heartbeat();
		expect(store.keep).toHaveBeenCalledOnce();
		expect(store.replace).not.toHaveBeenCalled();
	});

	it('종료할 때 기다리던 변경을 마저 써요', async () => {
		const { mirror, guilds, nameOf } = setup();
		await mirror.syncShard(0);
		guilds.set(A, lists('새 이름'));
		mirror.guildChanged(A);
		await mirror.stop();
		expect(nameOf(A)).toBe('새 이름');
	});
});
