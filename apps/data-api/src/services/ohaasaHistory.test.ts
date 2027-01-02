import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@sirubot/prisma';
import type { DailyHoroscope } from '../providers/types.ts';
import { completeRanking, parseOhaasaDate, readOhaasaHistory, recordOhaasaRanks } from './ohaasaHistory.ts';

function daily(ranks: number[], date = '2026/12/06'): DailyHoroscope {
	return {
		date,
		source: 'ohaasa',
		translated: false,
		horoscopes: ranks.map((rank, i) => ({
			rank,
			zodiacCode: String(i + 1).padStart(2, '0'),
			zodiac: { jp: '', ko: '', en: '' },
			content: '',
			lucky: ''
		}))
	};
}

const FULL = [3, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12];

describe('parseOhaasaDate', () => {
	it('parses the provider date as UTC midnight', () => {
		expect(parseOhaasaDate('2026/12/06')?.toISOString()).toBe('2026-12-06T00:00:00.000Z');
		expect(parseOhaasaDate('20261206')?.toISOString()).toBe('2026-12-06T00:00:00.000Z');
		expect(parseOhaasaDate('2026-12-06')).toBeNull();
	});
});

describe('completeRanking', () => {
	it('accepts 12 signs with each rank once', () => {
		expect(completeRanking(daily(FULL))?.get('02')).toBe(1);
	});
	it('rejects missing signs or repeated ranks', () => {
		expect(completeRanking(daily(FULL.slice(0, 11)))).toBeNull();
		expect(completeRanking(daily([1, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toBeNull();
	});
});

describe('recordOhaasaRanks', () => {
	it('writes one row per sign and skips duplicates', async () => {
		const createMany = vi.fn(async () => ({ count: 12 }));
		const db = { ohaasaRank: { createMany } } as unknown as PrismaClient;
		await expect(recordOhaasaRanks(db, daily(FULL))).resolves.toBe(true);
		const call = createMany.mock.calls[0] as unknown as [{ data: { zodiacCode: string; rank: number }[]; skipDuplicates: boolean }];
		expect(call[0].skipDuplicates).toBe(true);
		expect(call[0].data).toHaveLength(12);
		expect(call[0].data[1]).toMatchObject({ zodiacCode: '02', rank: 1 });
	});
	it('does not write an incomplete ranking', async () => {
		const createMany = vi.fn();
		const db = { ohaasaRank: { createMany } } as unknown as PrismaClient;
		await expect(recordOhaasaRanks(db, daily(FULL.slice(0, 5)))).resolves.toBe(false);
		expect(createMany).not.toHaveBeenCalled();
	});
});

describe('readOhaasaHistory', () => {
	it('groups rows by day within the window', async () => {
		const findMany = vi.fn(async () => [
			{ date: new Date('2026-12-05T00:00:00Z'), zodiacCode: '01', rank: 4 },
			{ date: new Date('2026-12-05T00:00:00Z'), zodiacCode: '02', rank: 1 },
			{ date: new Date('2026-12-06T00:00:00Z'), zodiacCode: '01', rank: 2 }
		]);
		const db = { ohaasaRank: { findMany } } as unknown as PrismaClient;
		const result = await readOhaasaHistory(db, 7, new Date('2026-12-06T12:00:00Z'));
		expect(result.days).toEqual([
			{ date: '2026-12-05', ranks: { '01': 4, '02': 1 } },
			{ date: '2026-12-06', ranks: { '01': 2 } }
		]);
		const where = (findMany.mock.calls[0] as unknown as [{ where: { date: { gte: Date } } }])[0].where;
		expect(where.date.gte.toISOString()).toBe('2026-11-30T00:00:00.000Z');
	});
});
