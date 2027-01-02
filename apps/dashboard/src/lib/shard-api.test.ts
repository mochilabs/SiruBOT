import { describe, expect, it } from "vitest";

import { toPublicShardsSummary } from "./shard-api";

describe("toPublicShardsSummary", () => {
	it("hostname, wsId, 바이트 단위 memoryUsage를 제거하고 memoryMB로 반올림해요", () => {
		const raw = {
			processes: [
				{
					wsId: "ws-secret-42",
					hostname: "prod-bot-node-01.internal",
					shardIds: [0, 1],
					status: "ready",
					guilds: 120,
					players: 14,
					memoryUsage: 256 * 1024 * 1024 + 12_345,
					uptime: 3600,
					lastHeartbeat: 1_700_000_000_000,
					connectedAt: 1_699_996_400_000,
				},
			],
			stats: {
				shardCount: 2,
				shardsPerProcess: 2,
				processCount: 1,
				allocatedShards: 2,
				totalGuilds: 120,
				totalPlayers: 14,
				totalMemoryMB: 256,
			},
		};

		const summary = toPublicShardsSummary(raw);

		expect(summary.stats).toEqual(raw.stats);
		expect(summary.processes).toEqual([
			{
				shardIds: [0, 1],
				status: "ready",
				guilds: 120,
				players: 14,
				memoryMB: 256,
				uptime: 3600,
				lastHeartbeat: 1_700_000_000_000,
				connectedAt: 1_699_996_400_000,
			},
		]);
		const serialized = JSON.stringify(summary);
		expect(serialized).not.toContain("ws-secret-42");
		expect(serialized).not.toContain("prod-bot-node-01.internal");
		expect(serialized).not.toContain("memoryUsage");
	});
});
