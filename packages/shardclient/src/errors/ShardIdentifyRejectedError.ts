import type { IdentifyRejectReason } from '../ws-types/index.ts';

export class ShardIdentifyRejectedError extends Error {
	public constructor(public readonly reason: Exclude<IdentifyRejectReason, 'no_shards'>) {
		super(`Shard manager rejected identify: ${reason}`);
		this.name = 'ShardIdentifyRejectedError';
	}
}
