import { getShardManagerEnv } from "@/lib/env";

export interface ShardProcessInfo {
	wsId: string;
	hostname?: string;
	shardIds: number[];
	status: string;
	guilds: number;
	players: number;
	memoryUsage: number;
	uptime: number;
	lastHeartbeat: number;
	connectedAt: number;
}

export interface PublicShardProcessInfo {
	shardIds: number[];
	status: string;
	guilds: number;
	players: number;
	memoryMB: number;
	uptime: number;
	lastHeartbeat: number;
	connectedAt: number;
}

export interface ShardAggregateStats {
	shardCount: number;
	shardsPerProcess: number;
	processCount: number;
	allocatedShards: number;
	totalGuilds: number;
	totalPlayers: number;
	totalMemoryMB: number;
}

export interface ShardsResponse {
	processes: ShardProcessInfo[];
	stats: ShardAggregateStats;
}

export interface PublicShardsResponse {
	processes: PublicShardProcessInfo[];
	stats: ShardAggregateStats;
}

export function toPublicShardsSummary(data: ShardsResponse): PublicShardsResponse {
	return {
		processes: data.processes.map(
			({ shardIds, status, guilds, players, memoryUsage, uptime, lastHeartbeat, connectedAt }) => ({
				shardIds,
				status,
				guilds,
				players,
				memoryMB: Math.round(memoryUsage / 1024 / 1024),
				uptime,
				lastHeartbeat,
				connectedAt,
			}),
		),
		stats: data.stats,
	};
}

function getShardManagerAuthKey(): string {
	const key = getShardManagerEnv().authKey;
	if (!key) {
		throw new Error('[shard-api] SHARD_MANAGER_AUTH_KEY 환경변수가 설정되지 않았습니다.');
	}
	return key;
}

export async function fetchShards(): Promise<ShardsResponse | null> {
	let authKey: string;
	try {
		authKey = getShardManagerAuthKey();
	} catch (error) {
		console.error(error);
		return null;
	}
	try {
		const res = await fetch(`${getShardManagerEnv().url}/api/shards`, {
			cache: 'no-store',
			headers: {
				Authorization: authKey,
			},
		});
		if (!res.ok) return null;
		return await res.json();
	} catch {
		return null;
	}
}
