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
		['', '을/를', '을(를)']
	] as const)('%s + %s → %s', (word, pair, expected) => {
		expect(josa(word, pair)).toBe(expected);
	});
});
