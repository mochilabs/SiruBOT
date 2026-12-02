import { describe, expect, it } from 'vitest';
import { nowPlayingCardSchema } from './dataApiContract.ts';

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
});
