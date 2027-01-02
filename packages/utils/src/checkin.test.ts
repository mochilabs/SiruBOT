import { describe, expect, it } from 'vitest';
import { activeStreak, parseLegacyCheckin } from './checkin.js';

const day = (key: string) => new Date(`${key}T00:00:00Z`);

describe('checkin', () => {
	it('keeps a streak through today and yesterday only', () => {
		const today = day('2026-12-27');
		expect(activeStreak({ day: today, streak: 5 }, today)).toBe(5);
		expect(activeStreak({ day: day('2026-12-26'), streak: 5 }, today)).toBe(5);
		expect(activeStreak({ day: day('2026-12-25'), streak: 5 }, today)).toBe(0);
		expect(activeStreak(null, today)).toBe(0);
	});

	it('reads old records and ignores broken ones', () => {
		expect(parseLegacyCheckin({ streak: 3, day: '2026-12-26' })).toEqual({ streak: 3, day: day('2026-12-26') });
		for (const meta of [null, {}, { streak: '3', day: '2026-12-26' }, { streak: 3, day: 'x' }]) expect(parseLegacyCheckin(meta)).toBeNull();
	});
});
