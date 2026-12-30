// Read-only copy of the bot's channel and role lists in Redis: the bot writes it, data-api reads it.
// One hash per shard and kind, one field per guild. A missing field means "ask the bot".
import { z } from 'zod';
import { guildChannelItemSchema, guildRoleItemSchema } from './guildData.js';

export const GUILD_MIRROR_KINDS = ['channels', 'roles'] as const;
export type GuildMirrorKind = (typeof GUILD_MIRROR_KINDS)[number];

export const GUILD_MIRROR_SHARD_COUNT_KEY = 'sirubot:guild-mirror:shard-count';

/** How long the lists outlive the bot process that wrote them. */
export const GUILD_MIRROR_TTL_SECONDS = 10 * 60;

export const guildMirrorEntrySchema = z.object({
	guildId: z.string(),
	channels: z.array(guildChannelItemSchema).max(1000).optional(),
	roles: z.array(guildRoleItemSchema).max(500).optional()
});
export type GuildMirrorEntry = z.infer<typeof guildMirrorEntrySchema>;

export function guildShardId(guildId: string, shardCount: number): number {
	return Number((BigInt(guildId) >> 22n) % BigInt(shardCount));
}

export function guildMirrorBucketKey(shardCount: number, shardId: number, kind: GuildMirrorKind): string {
	return `sirubot:guild-mirror:${shardCount}:${shardId}:${kind}`;
}

/** The name a stored entry is signed under, so an entry cannot be moved to another guild or bucket. */
export function guildMirrorSignName(bucketKey: string, guildId: string): string {
	return `${bucketKey}:${guildId}`;
}
