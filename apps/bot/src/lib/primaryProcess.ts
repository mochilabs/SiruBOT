import { container } from '@sapphire/framework';

/** Every bot process hears a request that names no guild, so only the one that owns shard 0 answers. */
export function isPrimaryProcess(): boolean {
	const shardIds = container.shardInfo?.shardIds;
	return !shardIds?.length || shardIds.includes(0);
}

const RPC_CLAIM_TTL_SECONDS = 60;

/** 전역 RPC를 Redis SET NX로 선점해요. Redis가 내려갔을 때만 대표(샤드 0) 프로세스로 폴백해요. */
export async function claimOrPrimary(scope: string, requestId: string, ttlSeconds = RPC_CLAIM_TTL_SECONDS): Promise<boolean> {
	const store = container.redisStore;
	const claimed =
		typeof store?.tryClaimOnce === 'function' ? await store.tryClaimOnce(`sirubot:rpc:claim:${scope}:${requestId}`, ttlSeconds) : null;
	return claimed ?? isPrimaryProcess();
}
