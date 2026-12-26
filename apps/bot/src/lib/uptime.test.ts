import { describe, expect, it } from 'vitest';
import { formatDayHourMinute } from './uptime.ts';

describe('formatDayHourMinute', () => {
	it.each([
		[30, '1분 미만'],
		[5 * 60, '5분'],
		[4 * 3600 + 12 * 60, '4시간 12분'],
		[3 * 86400 + 4 * 3600 + 5 * 60, '3일 4시간'],
		[86400, '1일']
	])('%i초는 %s', (seconds, text) => {
		expect(formatDayHourMinute(seconds)).toBe(text);
	});
});
