import { describe, expect, it } from 'vitest';
import { playerStateResponseSchema, playerStateSchema } from './playerState.ts';

function sampleState() {
	return {
		guildId: '123',
		playing: true,
		paused: false,
		positionMs: 42_000,
		durationMs: 180_000,
		trackTitle: '곡 제목',
		trackAuthor: '아티스트',
		artworkUrl: null,
		isStream: false,
		queue: [{ title: 't', author: 'a', durationMs: 1_000, artworkUrl: null, isStream: false, requesterName: '유저' }],
		queueLength: 1,
		repeatMode: 'off' as const,
		volume: 10,
		requesterName: '유저',
		sourceName: 'youtube',
		updatedAt: 1_000
	};
}

describe('playerState schema contract', () => {
	it('accepts the publisher payload shape and keeps fields', () => {
		const result = playerStateSchema.safeParse(sampleState());
		expect(result.success).toBe(true);
		if (result.success) expect(result.data.queue[0]?.requesterName).toBe('유저');
	});

	it('rejects an unknown repeat mode and a wrong queue item shape', () => {
		expect(playerStateSchema.safeParse({ ...sampleState(), repeatMode: 'all' }).success).toBe(false);
		expect(playerStateSchema.safeParse({ ...sampleState(), queue: [{ title: 1 }] }).success).toBe(false);
	});

	it('공간 음향을 그대로 옮기고, 모르는 소리가 와도 나머지 상태는 살려요', () => {
		const filters = { toggles: [], eq: Array(10).fill(0), eqPreset: null };
		const spatial = { enabled: true, sound: 'aura', level: 'strong' };
		expect(playerStateSchema.parse({ ...sampleState(), filters: { ...filters, spatial } }).filters?.spatial).toEqual(spatial);
		const unknown = playerStateSchema.parse({ ...sampleState(), filters: { ...filters, spatial: { ...spatial, sound: 'future' } } });
		expect(unknown.filters?.spatial).toBeUndefined();
		expect(unknown.filters?.toggles).toEqual([]);
	});

	it('keeps the explicit ended tombstone flag', () => {
		const result = playerStateSchema.safeParse({ ...sampleState(), ended: true });
		expect(result.success).toBe(true);
		if (result.success) expect(result.data.ended).toBe(true);
	});

	it('still accepts snapshots without ended — 구버전 봇 퍼블리셔와 호환돼요', () => {
		const result = playerStateSchema.safeParse(sampleState());
		expect(result.success).toBe(true);
		if (result.success) expect(result.data.ended).toBeUndefined();
	});
});

describe('playerStateResponse schema contract', () => {
	it('adds ageMs and stale on top of the snapshot', () => {
		const result = playerStateResponseSchema.safeParse({ ...sampleState(), ageMs: 1_200, stale: false });
		expect(result.success).toBe(true);
		if (result.success) expect(result.data.stale).toBe(false);
	});

	it('rejects without the hub-added fields', () => {
		expect(playerStateResponseSchema.safeParse(sampleState()).success).toBe(false);
	});
});
