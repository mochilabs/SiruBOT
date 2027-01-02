import { describe, expect, it } from 'vitest';
import { voiceServerCardSchema } from '@sirubot/utils/dataApiContract';
import { niceMax, renderVoiceServerCard, segments, spanLabel, VOICE_SERVER_CARD_WIDTH } from './voiceServerCard.tsx';

const sample = (at: number, pingMs: number | null, playing: number | null = pingMs) => ({ at: at * 60_000, pingMs, playing });

describe('voiceServerCard', () => {
	it('축 끝은 깔끔한 수로 올리고, 값이 작아도 바닥값은 담아요', () => {
		expect([12, 50, 51, 130, 999].map((value) => niceMax(value, 50))).toEqual([50, 50, 100, 200, 1_000]);
		expect(niceMax(0, 5)).toBe(5);
	});

	it('끊겼던 곳에서 선을 나눠요', () => {
		const values = [null, 1, 2, null, null, 3].map((value, at) => ({ at, value }));
		expect(segments(values).map((run) => run.map(({ value }) => value))).toEqual([[1, 2], [3]]);
	});

	it('지난 시간을 읽기 쉽게 적어요', () => {
		expect([0, 3, 59, 64, 119, 130].map((minutes) => spanLabel(minutes * 60_000))).toEqual([
			'1분 전',
			'3분 전',
			'59분 전',
			'1시간 전',
			'2시간 전',
			'2시간 10분 전'
		]);
	});

	it.each([
		['보통', [sample(0, 20), sample(1, null), sample(2, 30)]],
		['모두 끊김', [sample(0, null), sample(1, null)]],
		['같은 시각', [sample(1, 5), sample(1, 5)]]
	])('%s 기록도 그려요', async (_name, samples) => {
		const png = await renderVoiceServerCard(voiceServerCardSchema.parse({ themePreset: 'blue', samples }));
		expect(png.subarray(1, 4).toString()).toBe('PNG');
		expect(png.readUInt32BE(16)).toBe(VOICE_SERVER_CARD_WIDTH);
	});
});
