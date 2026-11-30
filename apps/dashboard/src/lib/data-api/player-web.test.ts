import { beforeEach, describe, expect, it, vi } from "vitest";

import { forwardDataApiDelete, forwardDataApiGet, forwardDataApiPost } from "./client";
import {
	deletePlayerFilterPreset,
	fetchPlayerFilterPresets,
	fetchPlayerVoiceContext,
	requestPlayerControl,
	requestPlayerPlay,
	requestPlayerPlayPlaylist,
	requestPlayerSearch,
	savePlayerFilterPreset,
} from "./player-web";

vi.mock("./client", () => ({
	forwardDataApiDelete: vi.fn(),
	forwardDataApiPost: vi.fn(),
	forwardDataApiGet: vi.fn(),
}));

beforeEach(() => {
	vi.clearAllMocks();
});

describe("requestPlayerSearch", () => {
	it("검색 성공 시 tracks·voice를 실어 200으로 돌려줘요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({
			ok: true,
			data: {
				ok: true,
				tracks: [{ title: "곡", author: "아티스트", durationMs: 1000, artworkUrl: null, uri: "yt:abc", sourceName: "youtube", isStream: false }],
				voice: { inVoice: true, voiceChannelName: "일반", canControl: true, canPlay: true },
			},
		});
		await expect(requestPlayerSearch("guild-1", "user-1", "시루")).resolves.toEqual({
			ok: true,
			tracks: [{ title: "곡", author: "아티스트", durationMs: 1000, artworkUrl: null, uri: "yt:abc", sourceName: "youtube", isStream: false }],
			voice: { inVoice: true, voiceChannelName: "일반", canControl: true, canPlay: true },
			play: null,
			error: null,
			status: 200,
		});
		expect(forwardDataApiPost).toHaveBeenCalledWith("/v1/internal/player/search", { guildId: "guild-1", userId: "user-1", query: "시루" });
	});

	it("봇이 거절하면 status·한국어 안내를 그대로 옮겨요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: false, status: 403, message: "음성 채널에 먼저 접속해 주세요." });
		await expect(requestPlayerSearch("g", "u", "q")).resolves.toEqual({
			ok: false,
			tracks: null,
			voice: null,
			play: null,
			error: "음성 채널에 먼저 접속해 주세요.",
			status: 403,
		});
	});

	it("봇의 실패 코드는 code로 그대로 옮겨요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: false, status: 400, message: "검색 결과가 없어요.", code: "search_empty" });
		await expect(requestPlayerSearch("g", "u", "q")).resolves.toMatchObject({ ok: false, code: "search_empty", status: 400 });
	});

	it("실패 사유가 없으면 error가 null이에요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: false, status: 502, message: null });
		await expect(requestPlayerSearch("g", "u", "q")).resolves.toMatchObject({ ok: false, error: null, status: 502 });
	});
});

describe("requestPlayerPlay", () => {
	it("uri 본문으로 play 경로에 요청해요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: true, data: { ok: true, tracks: null, voice: null } });
		await expect(requestPlayerPlay("guild-1", "user-1", "https://youtube.com/watch?v=1")).resolves.toEqual({
			ok: true,
			tracks: null,
			voice: null,
			play: null,
			error: null,
			status: 200,
		});
		expect(forwardDataApiPost).toHaveBeenCalledWith("/v1/internal/player/play", {
			guildId: "guild-1",
			userId: "user-1",
			uri: "https://youtube.com/watch?v=1",
		});
	});
});

describe("requestPlayerPlayPlaylist", () => {
	it("긴 대기 시간과 함께 play-playlist 경로로 요청해요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: true, data: { ok: true, tracks: null, voice: null, play: { status: "started", title: "목록", count: 2 } } });
		await expect(requestPlayerPlayPlaylist("guild-1", "user-1", "pl-1", ["a", "b"])).resolves.toMatchObject({ ok: true, play: { count: 2 } });
		expect(forwardDataApiPost).toHaveBeenCalledWith(
			"/v1/internal/player/play-playlist",
			{ guildId: "guild-1", userId: "user-1", playlistId: "pl-1", trackIds: ["a", "b"] },
			{ timeoutMs: 65_000 },
		);
	});

	it("곡을 고르지 않으면 trackIds 키를 보내지 않아요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: true, data: { ok: true, tracks: null, voice: null } });
		await requestPlayerPlayPlaylist("guild-1", "user-1", "pl-1");
		expect(vi.mocked(forwardDataApiPost).mock.calls[0]?.[1]).not.toHaveProperty("trackIds");
	});
});

describe("requestPlayerPlay outcome", () => {
	it("봇이 알려준 재생 결과를 그대로 넘겨요", async () => {
		const play = { status: "queued" as const, title: "Song", count: 1, position: 3 };
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: true, data: { ok: true, tracks: null, voice: null, play } });
		await expect(requestPlayerPlay("guild-1", "user-1", "https://youtube.com/watch?v=1")).resolves.toMatchObject({ ok: true, play });
	});
});

describe("requestPlayerControl", () => {
	it("value를 주면 본문에 함께 실어요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: true, data: { ok: true, tracks: null, voice: null } });
		await requestPlayerControl("guild-1", "user-1", "volume", 40);
		expect(forwardDataApiPost).toHaveBeenCalledWith("/v1/internal/player/control", {
			guildId: "guild-1",
			userId: "user-1",
			action: "volume",
			value: 40,
		});
	});

	it("value가 없으면 value 키 자체를 보내지 않아요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: true, data: { ok: true, tracks: null, voice: null } });
		await requestPlayerControl("guild-1", "user-1", "pause");
		expect(forwardDataApiPost).toHaveBeenCalledWith("/v1/internal/player/control", {
			guildId: "guild-1",
			userId: "user-1",
			action: "pause",
		});
	});

	it("toggles·bands·presetId를 주면 본문에 함께 실어요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({ ok: true, data: { ok: true, tracks: null, voice: null } });
		const bands = [0, 1, 2, 0, -1, 0, 0, 2, 3, 4];
		await requestPlayerControl("guild-1", "user-1", "filter-eq" as never, {
			toggles: ["nightcore"],
			bands,
			presetId: "bass",
		});
		expect(forwardDataApiPost).toHaveBeenCalledWith("/v1/internal/player/control", {
			guildId: "guild-1",
			userId: "user-1",
			action: "filter-eq",
			toggles: ["nightcore"],
			bands,
			presetId: "bass",
		});
	});
});

describe("filter presets client", () => {
	const preset = {
		id: "11111111-1111-4111-8111-111111111111",
		name: "내 프리셋",
		bands: [1, 0, 0, 0, 0, 0, 0, 0, 0, -1],
	};

	it("fetchPlayerFilterPresets는 userId를 인코딩해 프리셋 목록을 반환해요", async () => {
		vi.mocked(forwardDataApiGet).mockResolvedValue({
			ok: true,
			data: { ok: true, filterPresets: [preset] },
		});
		await expect(fetchPlayerFilterPresets("guild-1", "user 1")).resolves.toEqual({
			ok: true,
			presets: [preset],
			status: 200,
		});
		expect(forwardDataApiGet).toHaveBeenCalledWith(
			"/v1/internal/player/guild-1/filter-presets?userId=user%201",
		);
	});

	it("savePlayerFilterPreset는 새 프리셋을 저장하고 반환해요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({
			ok: true,
			data: { ok: true, filterPreset: preset },
		});
		await expect(
			savePlayerFilterPreset("guild-1", "user-1", {
				name: preset.name,
				bands: preset.bands,
			}),
		).resolves.toEqual({
			ok: true,
			preset,
			status: 200,
		});
		expect(forwardDataApiPost).toHaveBeenCalledWith(
			"/v1/internal/player/filter-presets",
			{
				guildId: "guild-1",
				userId: "user-1",
				name: preset.name,
				bands: preset.bands,
			},
		);
	});

	it("savePlayerFilterPreset는 presetId를 주면 덮어쓰기로 전달해요", async () => {
		vi.mocked(forwardDataApiPost).mockResolvedValue({
			ok: true,
			data: { ok: true, filterPreset: preset },
		});
		await savePlayerFilterPreset("guild-1", "user-1", {
			presetId: preset.id,
			name: preset.name,
			bands: preset.bands,
		});
		expect(forwardDataApiPost).toHaveBeenCalledWith(
			"/v1/internal/player/filter-presets",
			{
				guildId: "guild-1",
				userId: "user-1",
				presetId: preset.id,
				name: preset.name,
				bands: preset.bands,
			},
		);
	});

	it("deletePlayerFilterPreset는 DELETE 본문으로 삭제를 요청해요", async () => {
		vi.mocked(forwardDataApiDelete).mockResolvedValue({
			ok: true,
			data: { ok: true },
		});
		await expect(
			deletePlayerFilterPreset("guild-1", "user-1", preset.id),
		).resolves.toEqual({
			ok: true,
			status: 200,
		});
		expect(forwardDataApiDelete).toHaveBeenCalledWith(
			"/v1/internal/player/filter-presets",
			{
				guildId: "guild-1",
				userId: "user-1",
				presetId: preset.id,
			},
		);
	});
});

describe("fetchPlayerVoiceContext", () => {
	it("userId를 인코딩해 조회하고 voice만 돌려줘요", async () => {
		vi.mocked(forwardDataApiGet).mockResolvedValue({
			ok: true,
			data: { ok: true, voice: { inVoice: true, voiceChannelName: "일반", canControl: false, canPlay: false } },
		});
		await expect(fetchPlayerVoiceContext("guild-1", "user 1")).resolves.toEqual({
			ok: true,
			tracks: null,
			voice: { inVoice: true, voiceChannelName: "일반", canControl: false, canPlay: false },
			play: null,
			error: null,
			status: 200,
		});
		expect(forwardDataApiGet).toHaveBeenCalledWith("/v1/player/guild-1/voice-context?userId=user%201");
	});

	it("실패 시 status·안내를 그대로 옮겨요", async () => {
		vi.mocked(forwardDataApiGet).mockResolvedValue({ ok: false, status: 503, message: "Redis 장애" });
		await expect(fetchPlayerVoiceContext("g", "u")).resolves.toEqual({
			ok: false,
			tracks: null,
			voice: null,
			play: null,
			error: "Redis 장애",
			status: 503,
		});
	});
});
