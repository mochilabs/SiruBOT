import { DAY_MS } from './kst.js';

/** `day` is UTC midnight of the KST calendar day, as `kstDay()` gives it. */
export interface CheckinDay {
	day: Date;
	streak: number;
}

/** A streak goes on while the last check-in was today or yesterday. */
export function activeStreak(last: CheckinDay | null, today: Date): number {
	return last && last.day.getTime() >= today.getTime() - DAY_MS ? last.streak : 0;
}

/** Check-ins from before they were kept per server: `GameRecord.meta` with `{ streak, day: 'YYYY-MM-DD' }`. */
export function parseLegacyCheckin(meta: unknown): CheckinDay | null {
	const { streak, day } = (meta as { streak?: unknown; day?: unknown } | null) ?? {};
	if (typeof streak !== 'number' || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
	return { streak, day: new Date(`${day}T00:00:00Z`) };
}
