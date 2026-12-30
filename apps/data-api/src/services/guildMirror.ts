import {
	GUILD_MIRROR_SHARD_COUNT_KEY,
	guildMirrorBucketKey,
	guildMirrorEntrySchema,
	guildMirrorSignName,
	guildShardId,
	type GuildMirrorEntry,
	type GuildMirrorKind
} from '@sirubot/utils';
import { unwrapRedisMessage, type RedisSigning } from '@sirubot/utils/redisEnvelope';
import { sharedCache } from '../utils/cache.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('guildMirror');

/** The list the bot last wrote, or null when the bot has to be asked. */
export async function readGuildMirror<TKind extends GuildMirrorKind>(
	guildId: string,
	kind: TKind,
	signing: RedisSigning
): Promise<NonNullable<GuildMirrorEntry[TKind]> | null> {
	const client = sharedCache.getClient();
	if (!client) return null;
	try {
		const shardCount = Number(await client.get(GUILD_MIRROR_SHARD_COUNT_KEY));
		if (!Number.isInteger(shardCount) || shardCount < 1) return null;
		const key = guildMirrorBucketKey(shardCount, guildShardId(guildId, shardCount), kind);
		const raw = await client.hGet(key, guildId);
		if (!raw) return null;
		// An entry is rewritten only when the guild changes; the bucket's TTL is what limits its age.
		const { body, reason } = unwrapRedisMessage(signing, guildMirrorSignName(key, guildId), raw, { maxAgeMs: Infinity });
		if (body === null) {
			logger.warn(`Guild mirror entry rejected for ${guildId}: ${reason}`);
			return null;
		}
		const entry = guildMirrorEntrySchema.safeParse(JSON.parse(body));
		if (!entry.success || entry.data.guildId !== guildId) return null;
		return entry.data[kind] ?? null;
	} catch (error) {
		logger.debug(`Guild mirror read failed for ${guildId}: ${String(error)}`);
		return null;
	}
}
