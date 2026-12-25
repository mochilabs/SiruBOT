import { describe, expect, it } from 'vitest';
import { buildLyricCues, cueIndexAt, lyricFrame, maxLyricRows, MIN_CUE_MS } from './lyricCues.ts';

const line = (startMs: number, text: string) => ({ startMs, text });

describe('buildLyricCues', () => {
	it('줄이 아무리 촘촘해도 묶음은 3초 이상 떨어지고 빠지는 줄이 없어요', () => {
		let seed = 7;
		const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
		for (const gap of [0, 400, 1_500, 4_000, 12_000]) {
			let at = 0;
			const lines = Array.from({ length: 200 }, (_, index) =>
				line((at += Math.floor(random() * gap * 2)), random() < 0.15 ? '' : `줄 ${index}`)
			);
			const cues = buildLyricCues(lines);
			for (let i = 1; i < cues.length; i++) expect(cues[i]!.startMs - cues[i - 1]!.startMs).toBeGreaterThanOrEqual(MIN_CUE_MS);
			expect(cues.flatMap((cue) => cue.lines)).toEqual(lines.map((item) => item.text).filter(Boolean));
		}
	});

	it('같은 시각의 두 줄은 한 묶음이에요', () => {
		expect(buildLyricCues([line(1_000, 'Hello'), line(1_000, '안녕'), line(5_000, 'Bye')])).toEqual([
			{ startMs: 1_000, lines: ['Hello', '안녕'] },
			{ startMs: 5_000, lines: ['Bye'] }
		]);
	});

	it('짧은 빈 줄은 넘기고, 긴 간주와 끝난 뒤는 빈 묶음으로 보여줘요', () => {
		expect(buildLyricCues([line(0, 'a'), line(3_000, ''), line(6_000, 'b')]).map((cue) => cue.lines)).toEqual([['a'], ['b']]);
		expect(buildLyricCues([line(0, 'a'), line(1_000, ''), line(30_000, 'b'), line(35_000, '')])).toEqual([
			{ startMs: 0, lines: ['a'] },
			{ startMs: 3_000, lines: [] },
			{ startMs: 30_000, lines: ['b'] },
			{ startMs: 35_000, lines: [] }
		]);
	});
});

describe('lyricFrame', () => {
	const cues = buildLyricCues([line(1_000, 'one'), line(2_000, 'two'), line(8_000, 'three')]);

	it('첫 줄 전에는 -1이고, 가사 옆의 빈 앞뒤 줄은 음표로 채워요', () => {
		expect(cueIndexAt(cues, 500)).toBe(-1);
		expect(lyricFrame(cues, -1, null)).toEqual({
			cue: -1,
			previous: [],
			current: [],
			translation: null,
			next: ['one'],
			blank: 0
		});
		expect(lyricFrame(cues, 0, null)).toMatchObject({ previous: ['♪'], current: ['one', 'two'], next: ['three'] });
		expect(lyricFrame(cues, 1, null)).toMatchObject({ previous: ['two'], next: ['♪'] });
	});

	it('번역이 있는 곡은 번역 없는 줄에서도 자리를 지켜요', () => {
		const translation = { one: '하나', two: '둘' };
		expect(lyricFrame(cues, 0, translation).translation).toEqual(['하나', '둘']);
		expect(lyricFrame(cues, 1, translation).translation).toEqual(['♪']);
	});

	it('긴 가사는 낱말 단위로 줄을 바꾸고, 어느 묶음이든 줄 수가 같아요', () => {
		const long = buildLyricCues([
			line(1_000, 'short'),
			line(5_000, 'Drink the irresponsibility you mortals love, nothing personal'),
			line(9_000, 'end')
		]);
		expect(lyricFrame(long, 1, null).current).toEqual(['Drink the irresponsibility you', 'mortals love, nothing personal']);
		const rows = maxLyricRows(long, null);
		const heights = [-1, 0, 1, 2].map((cue) => {
			const frame = lyricFrame(long, cue, null, rows);
			return frame.previous.length + Math.max(1, frame.current.length) + frame.next.length + frame.blank;
		});
		expect(new Set(heights)).toEqual(new Set([4]));
	});

	it('이어지는 빈 자리는 한 줄로 합쳐요', () => {
		const gap = buildLyricCues([line(5_000, 'one'), line(9_000, ''), line(30_000, 'two'), line(40_000, '')]);
		const translation = { one: '하나' };
		const at = (cue: number) => {
			const { previous, current, translation: translated, next } = lyricFrame(gap, cue, translation);
			return [previous, current, translated, next];
		};
		expect(at(-1)).toEqual([[], [], null, ['one']]);
		expect(at(1)).toEqual([['one'], [], null, ['two']]);
		expect(at(3)).toEqual([['two'], [], null, []]);
		expect(lyricFrame(buildLyricCues([line(0, 'end')]), 0, translation)).toMatchObject({ translation: ['♪'], next: [] });
	});

	it('함께 나오는 가사는 이어 붙이지 않고 원래 줄대로 나눠요', () => {
		const at = (...texts: string[]) => lyricFrame(buildLyricCues(texts.map((text, index) => line(index * 500, text))), 0, null).current;
		expect(at('첫 줄', '둘째 줄', '셋째 줄')).toEqual(['첫 줄', '둘째 줄', '셋째 줄']);
		expect(at('Drink the irresponsibility you mortals love', "It's nothing personal, just business")).toEqual([
			'Drink the irresponsibility you',
			'mortals love',
			"It's nothing personal, just",
			'business'
		]);
	});

	it('아주 긴 줄이 한 번 있어도 짧은 가사 아래를 두 줄까지만 비워요', () => {
		expect(lyricFrame(cues, 0, null, 9).blank).toBe(2);
	});
});
