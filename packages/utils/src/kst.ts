// Korea Standard Time (UTC+9, no DST) helpers shared by every app.
export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface KstParts {
	/** Full year, e.g. 2026. */
	year: number;
	/** 0-based month, like Date#getUTCMonth. */
	month: number;
	day: number;
	hour: number;
	minute: number;
	/** 0 = Sunday, like Date#getUTCDay. */
	weekday: number;
}

export function kstParts(at: Date = new Date()): KstParts {
	const shifted = new Date(at.getTime() + KST_OFFSET_MS);
	return {
		year: shifted.getUTCFullYear(),
		month: shifted.getUTCMonth(),
		day: shifted.getUTCDate(),
		hour: shifted.getUTCHours(),
		minute: shifted.getUTCMinutes(),
		weekday: shifted.getUTCDay()
	};
}

/** UTC instant of a KST wall-clock time. */
export function kstToUtc(year: number, month: number, day: number, hour = 0, minute = 0): Date {
	return new Date(Date.UTC(year, month, day, hour, minute) - KST_OFFSET_MS);
}

/** UTC midnight of the KST calendar day containing `at`. */
export function kstDay(at: Date = new Date()): Date {
	const { year, month, day } = kstParts(at);
	return new Date(Date.UTC(year, month, day));
}

/** `YYYY-MM-DD` for the KST calendar day containing `at`. */
export function kstDayKey(at: Date = new Date()): string {
	const { year, month, day } = kstParts(at);
	return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** `YYYY-MM-DD HH:mm` in KST. */
export function formatKstDateTime(at: Date): string {
	const { year, month, day, hour, minute } = kstParts(at);
	const p = (n: number) => String(n).padStart(2, '0');
	return `${year}-${p(month + 1)}-${p(day)} ${p(hour)}:${p(minute)}`;
}

/** Parses `YYYY-MM-DD HH:mm` as KST; returns null for an invalid wall-clock time. */
export function parseKstDateTime(text: string): Date | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(text.trim());
	if (!match) return null;
	const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
	if (hour > 23 || minute > 59) return null;
	const date = kstToUtc(year, month - 1, day, hour, minute);
	const check = kstParts(date);
	if (check.year !== year || check.month !== month - 1 || check.day !== day || check.hour !== hour || check.minute !== minute) return null;
	return date;
}

/** UTC instant of the next KST `hour:minute` at or after `at`. */
export function nextKstTime(at: Date, hour: number, minute = 0): Date {
	const { year, month, day } = kstParts(at);
	const today = kstToUtc(year, month, day, hour, minute);
	return today.getTime() >= at.getTime() ? today : new Date(today.getTime() + DAY_MS);
}

/** Milliseconds until the next KST `hour:minute`, with optional jitter. */
export function msUntilKst(at: Date, hour: number, minute = 0, jitterMaxMs = 0): number {
	const jitter = jitterMaxMs > 0 ? Math.floor(Math.random() * jitterMaxMs) : 0;
	return nextKstTime(at, hour, minute).getTime() - at.getTime() + jitter;
}

/** 오하아사 방송일(`YYYY/MM/DD`). 일본 시간(KST와 같아요) 07시 전에는 전날 방송이에요. */
export function horoscopeDayKey(at: Date = new Date()): string {
	const shifted = new Date(at.getTime() + KST_OFFSET_MS);
	if (shifted.getUTCHours() < 7) shifted.setUTCDate(shifted.getUTCDate() - 1);
	return shifted.toISOString().slice(0, 10).replace(/-/g, '/');
}
