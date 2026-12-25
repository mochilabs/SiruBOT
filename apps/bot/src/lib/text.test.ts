import { describe, expect, it } from 'vitest';
import { lineNumber, truncateWidth } from './text.ts';

describe('truncateWidth', () => {
	it('폭에 맞으면 그대로 둬요', () => {
		expect(truncateWidth('Paper Lanterns', 14)).toBe('Paper Lanterns');
		expect(truncateWidth('노래', 4)).toBe('노래');
	});

	it('한글과 일본어는 두 칸으로 세서 잘라요', () => {
		expect(truncateWidth('abcdefgh', 6)).toBe('abcde…');
		expect(truncateWidth('가나다라마바', 7)).toBe('가나다…');
	});

	it('잘려서 안 닫힌 괄호는 떼어요', () => {
		expect(truncateWidth('ずっと真夜中でいいのに。『ミラーチューン』MV (ZUTOMAYO - MIRROR TUNE)', 46)).toBe(
			'ずっと真夜中でいいのに。『ミラーチューン』MV…'
		);
		expect(truncateWidth('노래 (Feat. A) [Official Music Video]', 24)).toBe('노래 (Feat. A)…');
	});
});

it('lineNumber는 목록 문법이 되지 않게 점을 글자로 적어요', () => {
	expect(lineNumber(3)).toBe('3\\.');
});
