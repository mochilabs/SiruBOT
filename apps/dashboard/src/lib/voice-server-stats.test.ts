import { describe, expect, it } from "vitest";

import { parseVoiceServerHistory, parseVoiceServerStats, toPublicVoiceServerHistory, toPublicVoiceServerSummary } from "./voice-server-stats";

const statsPayload = {
	updatedAt: "2026-12-13T06:30:00.000Z",
	intervalMs: 60000,
	totals: {
		onlineNodes: 2,
		totalNodes: 3,
		players: 5,
		playingPlayers: 3,
		memoryUsage: 0.412,
		cpuSystemLoad: 0.14,
		cpuLavalinkLoad: null,
	},
	cache: { available: true, cachedTracks: 142, totalSizeBytes: 1, maxSizeBytes: 2, playbackHits: 1, playbackRequests: 2, playbackHitRate: 0.5 },
	reliability: { windowHours: 1, trackExceptions: 0, loadFailed: 1, trackStuck: 0 },
	nodes: [{ name: "KOR-1", online: true, players: 3, playingPlayers: 2, uptimeMs: 1, memoryUsage: 0.39, cpuSystemLoad: 0.12, cpuLavalinkLoad: 0.005, updatedAt: null }],
};

const historyPayload = {
	hours: 24,
	bucketSec: 480,
	points: [
		{ time: "2026-12-13T06:00:00.000Z", players: 5, playingPlayers: 3, cpuSystemLoad: 0.13, cpuLavalinkLoad: null, memoryUsage: 0.4 },
		{ time: "2026-12-13T06:08:00.000Z", players: 4, playingPlayers: 2, cpuSystemLoad: null, cpuLavalinkLoad: null, memoryUsage: null },
	],
};

describe("parseVoiceServerStats 응답 검증", () => {
	it("공개 통계 응답을 받아들이고 null 부하 값도 허용해요", () => {
		const stats = parseVoiceServerStats(statsPayload);
		expect(stats?.totals.onlineNodes).toBe(2);
		expect(stats?.totals.cpuLavalinkLoad).toBeNull();
	});

	it("totals가 없거나 형식이 틀리면 null이에요", () => {
		expect(parseVoiceServerStats({ message: "reliabilityHours must be 1-24" })).toBeNull();
		expect(parseVoiceServerStats({ ...statsPayload, totals: { ...statsPayload.totals, players: "5" } })).toBeNull();
	});
});

describe("parseVoiceServerHistory 응답 검증", () => {
	it("points 배열을 그대로 돌려줘요", () => {
		expect(parseVoiceServerHistory(historyPayload)).toEqual(historyPayload.points);
	});

	it("포인트가 없으면 빈 시계열이에요", () => {
		expect(parseVoiceServerHistory({ hours: 1, bucketSec: 60, points: [] })).toEqual([]);
	});

	it("필수 필드가 빈 포인트가 하나라도 있으면 null — 일부만 그리지 않아요", () => {
		const broken = { ...historyPayload, points: [historyPayload.points[0], { time: "2026-12-13T06:16:00.000Z" }] };
		expect(parseVoiceServerHistory(broken)).toBeNull();
	});
});

describe("공개용 축약 (민감 필드 제거)", () => {
	it("toPublicVoiceServerSummary는 온라인 노드 수와 플레이어 합계만 내려줘요", () => {
		const stats = parseVoiceServerStats(statsPayload);
		expect(stats).not.toBeNull();
		const result = toPublicVoiceServerSummary(stats!);
		expect(result).toEqual({ nodeCount: 2, totalPlayers: 5, totalPlaying: 3 });
		expect(Object.keys(result).sort()).toEqual(["nodeCount", "totalPlayers", "totalPlaying"]);
	});

	it("toPublicVoiceServerHistory는 CPU·메모리 부하를 내려주지 않아요", () => {
		const result = toPublicVoiceServerHistory(historyPayload.points);
		expect(result[0]).toEqual({ time: "2026-12-13T06:00:00.000Z", players: 5, playingPlayers: 3 });
		expect(Object.keys(result[0]).sort()).toEqual(["players", "playingPlayers", "time"]);
	});
});
