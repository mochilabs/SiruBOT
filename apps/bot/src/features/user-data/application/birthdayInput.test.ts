import { describe, expect, it } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import { parseBirthdayInput } from './birthdayInput.ts';

describe('생일 입력', () => {
	it('숫자를 읽고, 두 칸이 비면 지우기로 알아들어요', () => {
		expect(parseBirthdayInput(' 3', '14 ')).toEqual({ month: 3, day: 14 });
		expect(parseBirthdayInput('02', '29')).toEqual({ month: 2, day: 29 });
		expect(parseBirthdayInput(' ', '')).toBeNull();
	});

	it.each([
		['3', ''],
		['', '14'],
		['2', '30'],
		['13', '1'],
		['0', '1'],
		['삼', '14'],
		['1.', '2']
	])('%s월 %s일은 받지 않아요', (month, day) => {
		expect(() => parseBirthdayInput(month, day)).toThrow(AppError);
	});
});
