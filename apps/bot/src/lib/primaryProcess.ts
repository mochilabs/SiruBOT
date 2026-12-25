import { container } from '@sapphire/framework';

/** Every bot process hears a request that names no guild, so only the one that owns shard 0 answers. */
export function isPrimaryProcess(): boolean {
	const shardIds = container.shardInfo?.shardIds;
	return !shardIds?.length || shardIds.includes(0);
}
