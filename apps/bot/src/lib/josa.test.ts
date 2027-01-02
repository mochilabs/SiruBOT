import { describe, expect, it } from 'vitest';
import { josa } from './josa.ts';

describe('josa', () => {
	it.each([
		['시루봇', '과/와', '과'],
		['노래', '을/를', '를'],
		['상품·마감', '을/를', '을'],
		['3', '을/를', '을'],
		['2', '을/를', '를'],
		['Snowborn', '을/를', '을(를)'],
		['', '을/를', '을(를)'],
		['/날씨', '으로/로', '로'],
		['/대기열', '으로/로', '로'],
		['/음악 검색', '으로/로', '으로'],
		['8', '으로/로', '로'],
		['3', '으로/로', '으로']
	] as const)('%s + %s → %s', (word, pair, expected) => {
		expect(josa(word, pair)).toBe(expected);
	});
});
