import { z } from "zod";

import { getVoiceServerStatsUrl } from "@/lib/env";

const nullableNumber = z.number().nullable();

const publicStatsSchema = z.object({
	updatedAt: z.string(),
	totals: z.object({
		onlineNodes: z.number(),
		totalNodes: z.number(),
		players: z.number(),
		playingPlayers: z.number(),
		memoryUsage: nullableNumber,
		cpuSystemLoad: nullableNumber,
		cpuLavalinkLoad: nullableNumber,
	}),
});

const publicHistorySchema = z.object({
	hours: z.number(),
	bucketSec: z.number(),
	points: z.array(
		z.object({
			time: z.string(),
			players: z.number(),
			playingPlayers: z.number(),
			cpuSystemLoad: nullableNumber,
			cpuLavalinkLoad: nullableNumber,
			memoryUsage: nullableNumber,
		}),
	),
});

export type VoiceServerStats = z.infer<typeof publicStatsSchema>;
export type VoiceServerHistoryPoint = z.infer<typeof publicHistorySchema>["points"][number];

export interface PublicVoiceServerSummary {
	nodeCount: number;
	totalPlayers: number;
	totalPlaying: number;
}

export function toPublicVoiceServerSummary(stats: VoiceServerStats): PublicVoiceServerSummary {
	return {
		nodeCount: stats.totals.onlineNodes,
		totalPlayers: stats.totals.players,
		totalPlaying: stats.totals.playingPlayers,
	};
}

export interface PublicVoiceServerHistoryPoint {
	time: string;
	players: number;
	playingPlayers: number;
}

export function toPublicVoiceServerHistory(points: VoiceServerHistoryPoint[]): PublicVoiceServerHistoryPoint[] {
	return points.map((point) => ({
		time: point.time,
		players: point.players,
		playingPlayers: point.playingPlayers,
	}));
}

export function parseVoiceServerStats(payload: unknown): VoiceServerStats | null {
	const parsed = publicStatsSchema.safeParse(payload);
	return parsed.success ? parsed.data : null;
}

export function parseVoiceServerHistory(payload: unknown): VoiceServerHistoryPoint[] | null {
	const parsed = publicHistorySchema.safeParse(payload);
	return parsed.success ? parsed.data.points : null;
}

async function fetchPublicStats<T>(path: string, parse: (payload: unknown) => T | null): Promise<T | null> {
	try {
		const res = await fetch(`${getVoiceServerStatsUrl()}${path}`, {
			cache: "no-store",
			signal: AbortSignal.timeout(10_000),
		});
		if (!res.ok) return null;
		return parse(await res.json());
	} catch {
		return null;
	}
}

export function fetchVoiceServerStats(): Promise<VoiceServerStats | null> {
	return fetchPublicStats("/api/public/stats", parseVoiceServerStats);
}

export function fetchVoiceServerHistory(hours: number): Promise<VoiceServerHistoryPoint[] | null> {
	return fetchPublicStats(`/api/public/stats/history?hours=${hours}`, parseVoiceServerHistory);
}
