import { describe, expect, it } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import { formatDiceFormula, parseDiceFormula, rollDice } from './dice.ts';

describe('주사위 식', () => {
	it.each([
		['1d6', { count: 1, sides: 6, modifier: 0 }],
		['d20', { count: 1, sides: 20, modifier: 0 }],
		[' 2D6 + 3 ', { count: 2, sides: 6, modifier: 3 }],
		['20d1000-100', { count: 20, sides: 1000, modifier: -100 }],
		['1d6-0', { count: 1, sides: 6, modifier: 0 }]
	])('%s 를 읽어요', (text, roll) => {
		expect(parseDiceFormula(text)).toEqual(roll);
	});

	it.each(['', 'd', '2x6', '2d6+', '2d6+3+1', '0d6', '21d6', '1d1', '1d1001', '1d6+101', '99999999999999999999d6'])('%s 는 거절해요', (text) => {
		expect(() => parseDiceFormula(text)).toThrow(AppError);
	});

	it.each(['1d6', '2d6+3', '3d8-2'])('%s 를 읽고 다시 쓰면 같아요', (text) => {
		expect(formatDiceFormula(parseDiceFormula(text))).toBe(text);
	});

	it('개수만큼, 면 수 안에서 굴려요', () => {
		const values = rollDice({ count: 20, sides: 2, modifier: 0 });
		expect(values).toHaveLength(20);
		expect(values.every((value) => value === 1 || value === 2)).toBe(true);
	});
});
