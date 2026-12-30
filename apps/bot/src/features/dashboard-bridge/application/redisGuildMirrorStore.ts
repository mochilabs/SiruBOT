import { GUILD_MIRROR_SHARD_COUNT_KEY } from '@sirubot/utils';
import type { RedisClientType } from '@redis/client';
import type { GuildMirrorStore } from './guildMirror.ts';

/** Runs the commands and resolves to false when Redis is away or refuses them. */
export type RedisAttempt = (label: string, run: (redis: RedisClientType) => Promise<boolean>) => Promise<boolean>;

export function createRedisGuildMirrorStore(attempt: RedisAttempt): GuildMirrorStore {
	return {
		replace: (key, chunks, ttlSeconds) =>
			attempt(`Guild mirror replace (${key})`, async (redis) => {
				const draft = `${key}:draft`;
				await redis.del(draft);
				let empty = true;
				for (const fields of chunks) {
					await redis.multi().hSet(draft, fields).expire(draft, ttlSeconds).exec();
					empty = false;
				}
				if (empty) await redis.del(key);
				else await redis.rename(draft, key);
				return true;
			}),

		set: (key, fields, ttlSeconds) =>
			attempt(`Guild mirror set (${key})`, async (redis) => {
				await redis.multi().hSet(key, fields).expire(key, ttlSeconds).exec();
				return true;
			}),

		drop: (keys, field) =>
			attempt('Guild mirror drop', async (redis) => {
				await Promise.all(keys.map((key) => redis.hDel(key, field)));
				return true;
			}),

		keep: (keys, ttlSeconds) =>
			attempt('Guild mirror keep', async (redis) => {
				const kept = await Promise.all(keys.map((key) => redis.expire(key, ttlSeconds)));
				return kept.every((reply) => Number(reply) === 1);
			}),

		announceShardCount: (shardCount, ttlSeconds) =>
			attempt('Guild mirror shard count', async (redis) => {
				await redis.set(GUILD_MIRROR_SHARD_COUNT_KEY, String(shardCount), { EX: ttlSeconds });
				return true;
			})
	};
}
