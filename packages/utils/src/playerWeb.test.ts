import { describe, expect, it } from 'vitest';
import {
	playerWebControlActionSchema,
	playerWebControlRequestSchema,
	playerWebPlayPlaylistRequestSchema,
	playerWebPlayRequestSchema,
	PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS,
	playerWebSearchRequestSchema,
	PLAYER_WEB_MAX_SEARCH_TRACKS,
	playerWebResponseSchema,
	playerWebTrackSchema,
	playerWebVoiceContextRequestSchema,
	playerVoiceContextSchema
} from './playerWeb.ts';

const REQUEST_ID = 'b3c1e7a4-9f2d-4c8b-a6e0-1d5f7b9c3a11';
const VALID_BASE = { requestId: REQUEST_ID, guildId: '123456789012345678', userId: '987654321098765432' };

function sampleTrack() {
	return {
		title: 'Never Gonna Give You Up',
		author: 'Rick Astley',
		durationMs: 213_000,
		artworkUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
		uri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
		sourceName: 'youtube',
		isStream: false
	};
}

describe('playerWeb request contracts', () => {
	it('rejects a non-uuid requestId and an unknown kind on the base schema', () => {
		expect(playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, requestId: 'not-a-uuid', kind: 'search', query: 'adele' }).success).toBe(
			false
		);
		expect(playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, kind: 'members', query: 'adele' }).success).toBe(false);
	});

	it('accepts a search request with a bounded query', () => {
		const result = playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, kind: 'search', query: '  adele hello  ' });
		expect(result.success).toBe(true);
		if (result.success) expect(result.data.userId).toBe(VALID_BASE.userId);
	});

	it('rejects a search request with an empty or too-long query', () => {
		expect(playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, kind: 'search', query: '' }).success).toBe(false);
		expect(playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, kind: 'search', query: 'a'.repeat(201) }).success).toBe(false);
	});

	it('rejects guildId/userId with Redis 키 구분자·공백 (키 주입 방지)', () => {
		for (const bad of ['guild:1', 'a b', 'x/y', '', '   ']) {
			expect(playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, guildId: bad, kind: 'search', query: 'x' }).success).toBe(false);
			expect(playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, userId: bad, kind: 'search', query: 'x' }).success).toBe(false);
		}
		expect(playerWebSearchRequestSchema.safeParse({ ...VALID_BASE, guildId: 'guild-1_2', kind: 'search', query: 'x' }).success).toBe(true);
	});

	it('requires a well-formed url for the play request', () => {
		expect(
			playerWebPlayRequestSchema.safeParse({ ...VALID_BASE, kind: 'play', uri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }).success
		).toBe(true);
		expect(playerWebPlayRequestSchema.safeParse({ ...VALID_BASE, kind: 'play', uri: 'not-a-url' }).success).toBe(false);
	});

	it('rejects non-http(s) and internal/private play uris (Lavalink 측 내부 fetch SSRF 방지)', () => {
		for (const uri of [
			'file:///etc/passwd',
			'data:text/plain,hi',
			'ftp://example.com/x',
			'http://127.0.0.1:3002/api/health',
			'http://169.254.169.254/latest/meta-data/',
			'http://localhost/track',
			'http://[::1]/track',
			'http://data-api:3002/v1/status'
		]) {
			expect(playerWebPlayRequestSchema.safeParse({ ...VALID_BASE, kind: 'play', uri }).success).toBe(false);
		}
		expect(playerWebPlayRequestSchema.safeParse({ ...VALID_BASE, kind: 'play', uri: 'http://example.com/track' }).success).toBe(true);
	});

	it('accepts every control action and validates required parameters', () => {
		for (const action of [
			'volume' as const,
			'pause' as const,
			'resume' as const,
			'skip' as const,
			'stop' as const,
			'repeat' as const,
			'queue-shuffle' as const,
			'queue-clear' as const,
			'queue-remove' as const,
			'queue-move' as const,
			'queue-jump' as const,
			'seek' as const,
			'previous' as const,
			'filter-toggles' as const,
			'filter-eq' as const,
			'filter-preset-builtin' as const,
			'filter-preset-user' as const,
			'filter-spatial' as const,
			'filter-reset' as const
		]) {
			expect(playerWebControlActionSchema.safeParse(action).success).toBe(true);
		}
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'volume', value: 80 }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'pause' }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'repeat' }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-shuffle' }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-clear' }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-remove', index: 0 }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-jump', index: 2 }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-move', from: 1, to: 0 }).success).toBe(true);
		expect(playerWebControlRequestSchema.parse({ ...VALID_BASE, kind: 'control', action: 'queue-remove', index: 0, uid: 'u1' })).toMatchObject({
			uid: 'u1'
		});
		expect(
			playerWebControlRequestSchema.parse({ ...VALID_BASE, kind: 'control', action: 'queue-move', from: 1, to: 0, uid: 'u1', toUid: 'u2' })
		).toMatchObject({ uid: 'u1', toUid: 'u2' });
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'seek', positionMs: 90_000 }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'seek' }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'seek', positionMs: -1 }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'volume' }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'volume', value: 151 }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-remove' }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-jump' }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-move', from: 1 }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'queue-move', from: 1, to: 1 }).success).toBe(false);

		const spatial = (change: unknown) =>
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-spatial', spatial: change }).success;
		expect(spatial({ enabled: true, sound: 'aura' })).toBe(true);
		expect(spatial({ level: 'strong' })).toBe(true);
		expect(spatial({})).toBe(false);
		expect(spatial({ sound: 'unknown' })).toBe(false);
		expect(spatial(undefined)).toBe(false);

		const bands = Array(10).fill(0);
		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-toggles', toggles: ['karaoke'] }).success
		).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-toggles' }).success).toBe(false);
		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-toggles', toggles: Array(11).fill('karaoke') })
				.success
		).toBe(false);

		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-eq', bands }).success).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-eq' }).success).toBe(false);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-eq', bands: [0, 1] }).success).toBe(false);
		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-eq', bands: [Number.NaN, ...Array(9).fill(0)] })
				.success
		).toBe(false);

		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-preset-builtin', presetId: 'bass' }).success
		).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-preset-builtin' }).success).toBe(false);
		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-preset-builtin', presetId: '   ' }).success
		).toBe(false);
		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-preset-builtin', presetId: 'a'.repeat(33) })
				.success
		).toBe(false);

		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-preset-user', presetId: REQUEST_ID }).success
		).toBe(true);
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-preset-user' }).success).toBe(false);
		expect(
			playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-preset-user', presetId: 'not-a-uuid' }).success
		).toBe(false);

		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'filter-reset' }).success).toBe(true);
	});

	it('rejects a control request with an unknown action', () => {
		expect(playerWebControlRequestSchema.safeParse({ ...VALID_BASE, kind: 'control', action: 'shuffle' }).success).toBe(false);
	});
});

describe('playerWeb response contract', () => {
	it('roundtrips a search response with track summaries', () => {
		const result = playerWebResponseSchema.safeParse({
			requestId: REQUEST_ID,
			guildId: VALID_BASE.guildId,
			kind: 'search',
			tracks: [sampleTrack()]
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.tracks?.[0]?.title).toBe('Never Gonna Give You Up');
			expect(result.data.error).toBeUndefined();
		}
	});

	it('accepts an error-only response carrying a korean message', () => {
		const result = playerWebResponseSchema.safeParse({
			requestId: REQUEST_ID,
			guildId: VALID_BASE.guildId,
			kind: 'play',
			error: '음성 채널에 먼저 접속해 주세요.'
		});
		expect(result.success).toBe(true);
		if (result.success) expect(result.data.error).toBe('음성 채널에 먼저 접속해 주세요.');
	});

	it('roundtrips a voice-context response and rejects bad shapes', () => {
		const result = playerWebResponseSchema.safeParse({
			requestId: REQUEST_ID,
			guildId: VALID_BASE.guildId,
			kind: 'voice-context',
			voice: { inVoice: true, voiceChannelName: '음악', canControl: true, canPlay: true }
		});
		expect(result.success).toBe(true);

		expect(playerVoiceContextSchema.safeParse({ inVoice: 'yes', voiceChannelName: null, canControl: false }).success).toBe(false);
		expect(playerVoiceContextSchema.safeParse({ inVoice: true, voiceChannelName: null, canControl: false }).success).toBe(false);
		expect(playerWebTrackSchema.safeParse(null as unknown).success).toBe(false);
	});

	it('rejects more tracks than the search limit', () => {
		const result = playerWebResponseSchema.safeParse({
			requestId: REQUEST_ID,
			guildId: VALID_BASE.guildId,
			kind: 'search',
			tracks: Array.from({ length: PLAYER_WEB_MAX_SEARCH_TRACKS + 1 }, sampleTrack)
		});
		expect(result.success).toBe(false);
	});

	it('rejects a non-uuid requestId', () => {
		expect(playerWebResponseSchema.safeParse({ requestId: 'not-a-uuid', guildId: VALID_BASE.guildId, kind: 'search' }).success).toBe(false);
	});
});

describe('playerWeb voice-context request contract', () => {
	it('strips unknown payload fields beyond the base shape (loose contract)', () => {
		const result = playerWebVoiceContextRequestSchema.safeParse({ ...VALID_BASE, kind: 'voice-context', query: 'adele' });
		expect(result.success).toBe(true);
		if (result.success) expect(result.data.kind).toBe('voice-context');
	});
});

describe('playerWebPlayPlaylistRequestSchema', () => {
	const playlistId = '6f1c0f7e-3b0d-4c5e-9d57-0f2f2f9c1a11';
	const base = { ...VALID_BASE, kind: 'play-playlist', playlistId };

	it('플레이리스트 전체 재생과 곡 선택 재생을 모두 받아요', () => {
		expect(playerWebPlayPlaylistRequestSchema.safeParse(base).success).toBe(true);
		expect(playerWebPlayPlaylistRequestSchema.safeParse({ ...base, trackIds: ['dQw4w9WgXcQ'] }).success).toBe(true);
	});

	it('플레이리스트 id 형식, 빈 선택, 상한을 넘는 선택은 거절해요', () => {
		expect(playerWebPlayPlaylistRequestSchema.safeParse({ ...base, playlistId: 'nope' }).success).toBe(false);
		expect(playerWebPlayPlaylistRequestSchema.safeParse({ ...base, trackIds: [] }).success).toBe(false);
		const tooMany = Array.from({ length: PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS + 1 }, (_, index) => `t${index}`);
		expect(playerWebPlayPlaylistRequestSchema.safeParse({ ...base, trackIds: tooMany }).success).toBe(false);
	});
});
