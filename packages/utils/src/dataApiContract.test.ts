import { describe, expect, it } from 'vitest';
import { chaptersQuerySchema, youtubeSuggestionsQuerySchema } from './crawlerContract.ts';
import { lyricsQuerySchema, nowPlayingCardSchema } from './dataApiContract.ts';

describe('dataApiContract', () => {
	it('accepts both clean brandLine and legacy emoji-decorated brandLine up to 300 chars', () => {
		const base = {
			trackId: 'jNQXAC9IVRw',
			title: 'Track Title',
			artist: 'Artist'
		};

		expect(nowPlayingCardSchema.parse({ ...base, brandLine: '시루봇 6.0.0 (abc1234)' }).brandLine).toBe('시루봇 6.0.0 (abc1234)');

		const legacy =
			'<:radio_wave:1234567890123456789> BETA-1 <:volume_muted:1234567890123456789> 100% <:info:1234567890123456789> 시루봇 6.0.0 (abc1234)';
		expect(legacy.length).toBeGreaterThan(120);
		expect(nowPlayingCardSchema.parse({ ...base, brandLine: legacy }).brandLine).toBe(legacy);
	});

	it('validates cache-provider query schemas consistently', () => {
		expect(lyricsQuerySchema.parse({ title: 'Song', durationMs: '180000' }).durationMs).toBe(180_000);
		expect(lyricsQuerySchema.safeParse({}).success).toBe(false);
		expect(chaptersQuerySchema.safeParse({ videoId: 'jNQXAC9IVRw', durationMs: 213_000 }).success).toBe(true);
		expect(youtubeSuggestionsQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
	});
});
