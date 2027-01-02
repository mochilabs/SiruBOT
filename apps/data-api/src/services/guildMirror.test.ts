import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GUILD_MIRROR_SHARD_COUNT_KEY, guildMirrorBucketKey, guildMirrorSignName, guildShardId } from '@sirubot/utils';
import { createRedisSigning, wrapRedisMessage } from '@sirubot/utils/redisEnvelope';

const { getClient } = vi.hoisted(() => ({ getClient: vi.fn() }));
vi.mock('../utils/cache.ts', () => ({ sharedCache: { getClient } }));

import { readGuildMirror } from './guildMirror.ts';

const GUILD = '123456789012345678';
const OTHER = '223456789012345678';
const signing = createRedisSigning('test-signing-key', { mode: 'v2' });
const key = guildMirrorBucketKey(4, guildShardId(GUILD, 4), 'roles');
const roles = [{ id: '1', name: '운영진', color: 0, position: 1, managed: false }];
const DAY_MS = 24 * 60 * 60 * 1000;

function redis(raw: string | null, shardCount: string | null = '4') {
	getClient.mockReturnValue({
		get: vi.fn(async (name: string) => (name === GUILD_MIRROR_SHARD_COUNT_KEY ? shardCount : null)),
		hGet: vi.fn(async (bucket: string, field: string) => (bucket === key && field === GUILD ? raw : null))
	});
}

describe('readGuildMirror', () => {
	beforeEach(() => vi.clearAllMocks());

	it('오래전에 쓴 항목도 버킷이 살아 있으면 읽어요', async () => {
		redis(wrapRedisMessage(signing, guildMirrorSignName(key, GUILD), { guildId: GUILD, roles }, Date.now() - 3 * DAY_MS));
		await expect(readGuildMirror(GUILD, 'roles', signing)).resolves.toEqual(roles);
	});

	it('사본이나 샤드 수가 없거나 Redis가 끊기면 봇에 묻도록 null을 줘요', async () => {
		redis(null);
		await expect(readGuildMirror(GUILD, 'roles', signing)).resolves.toBeNull();
		redis('{}', null);
		await expect(readGuildMirror(GUILD, 'roles', signing)).resolves.toBeNull();
		getClient.mockReturnValue(null);
		await expect(readGuildMirror(GUILD, 'roles', signing)).resolves.toBeNull();
	});

	it('서명이 없거나 다른 서버의 항목이면 받지 않아요', async () => {
		redis(JSON.stringify({ guildId: GUILD, roles }));
		await expect(readGuildMirror(GUILD, 'roles', signing)).resolves.toBeNull();
		const compat = createRedisSigning('test-signing-key');
		redis(wrapRedisMessage(compat, guildMirrorSignName(key, GUILD), { guildId: OTHER, roles }));
		await expect(readGuildMirror(GUILD, 'roles', compat)).resolves.toBeNull();
	});
});
