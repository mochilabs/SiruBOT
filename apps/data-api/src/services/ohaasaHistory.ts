import type { PrismaClient } from '@sirubot/prisma';
import type { OhaasaHistoryResponse } from '@sirubot/utils/dataApiContract';
import { getLogger } from '../utils/logger.ts';
import type { DailyHoroscope } from '../providers/types.ts';

const logger = getLogger('ohaasa-history');
const ZODIAC_COUNT = 12;
const DAY_MS = 86_400_000;

/** "2026/12/06", or "20261206" from older cache entries, to a UTC midnight Date, or null when malformed. */
export function parseOhaasaDate(date: string): Date | null {
	const match = /^(\d{4})\/?(\d{2})\/?(\d{2})$/.exec(date);
	if (!match) return null;
	const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
	return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Ranks worth storing: all 12 signs, each rank 1-12 used exactly once (the TV Asahi fallback can guess ranks). */
export function completeRanking(daily: DailyHoroscope): Map<string, number> | null {
	const ranks = new Map<string, number>();
	for (const h of daily.horoscopes) ranks.set(h.zodiacCode, h.rank);
	if (ranks.size !== ZODIAC_COUNT) return null;
	const seen = new Set(ranks.values());
	for (let rank = 1; rank <= ZODIAC_COUNT; rank++) if (!seen.has(rank)) return null;
	return ranks;
}

export async function recordOhaasaRanks(db: PrismaClient | null, daily: DailyHoroscope): Promise<boolean> {
	if (!db) return false;
	const date = parseOhaasaDate(daily.date);
	const ranks = completeRanking(daily);
	if (!date || !ranks) return false;
	try {
		await db.ohaasaRank.createMany({
			data: [...ranks].map(([zodiacCode, rank]) => ({ date, zodiacCode, rank, source: daily.source })),
			skipDuplicates: true
		});
		return true;
	} catch (error) {
		logger.warn(`record failed for ${daily.date}:`, String(error));
		return false;
	}
}

export async function readOhaasaHistory(db: PrismaClient, days: number, now = new Date()): Promise<OhaasaHistoryResponse> {
	const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
	const from = new Date(today - (days - 1) * DAY_MS);
	const rows = await db.ohaasaRank.findMany({
		where: { date: { gte: from } },
		select: { date: true, zodiacCode: true, rank: true },
		orderBy: { date: 'asc' }
	});
	const byDate = new Map<string, Record<string, number>>();
	for (const row of rows) {
		const key = row.date.toISOString().slice(0, 10);
		const ranks = byDate.get(key) ?? {};
		ranks[row.zodiacCode] = row.rank;
		byDate.set(key, ranks);
	}
	return { days: [...byDate].map(([date, ranks]) => ({ date, ranks })) };
}
