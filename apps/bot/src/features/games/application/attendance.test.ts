import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sirubot/utils', () => ({ emoji: (name: string) => name }));

import { createAttendance, isBadgeDay, nextBadge, streakBadge } from './attendance.ts';

interface Row {
	guildId: string;
	userId: string;
	day: Date;
	streak: number;
}
type Where = { guildId?: string; userId?: string; day?: Date | { gte?: Date; lt?: Date } };

const day = (key: string) => new Date(`${key}T00:00:00Z`);

/** 쓰는 조회만 흉내 낸 Checkin 테이블이에요. */
function fakeDb(rows: Row[], legacy: unknown = null) {
	const matches = (row: Row, where: Where) => {
		const { gte, lt } = where.day instanceof Date ? { gte: undefined, lt: undefined } : (where.day ?? {});
		return (
			(where.guildId === undefined || row.guildId === where.guildId) &&
			(where.userId === undefined || row.userId === where.userId) &&
			(gte === undefined || row.day >= gte) &&
			(lt === undefined || row.day < lt)
		);
	};
	const sorted = (where: Where, orderBy: unknown) => {
		const [order] = [orderBy].flat() as Record<string, string>[];
		const key = order && 'streak' in order ? 'streak' : 'day';
		const sign = order?.[key] === 'asc' ? 1 : -1;
		return rows.filter((row) => matches(row, where)).sort((a, b) => sign * (Number(a[key]) - Number(b[key])));
	};
	const db = {
		guild: { createMany: vi.fn() },
		user: { createMany: vi.fn() },
		gameRecord: { findFirst: vi.fn(async () => (legacy ? { meta: legacy } : null)) },
		checkin: {
			findFirst: vi.fn(async ({ where, orderBy }: { where: Where; orderBy?: unknown }) => sorted(where, orderBy)[0] ?? null),
			findUnique: vi.fn(
				async ({ where }: { where: { guildId_userId_day: Row } }) =>
					rows.find(
						(row) =>
							row.guildId === where.guildId_userId_day.guildId &&
							row.userId === where.guildId_userId_day.userId &&
							Number(row.day) === Number(where.guildId_userId_day.day)
					) ?? null
			),
			findMany: vi.fn(async ({ where, orderBy }: { where: Where; orderBy: unknown }) => sorted(where, orderBy)),
			aggregate: vi.fn(async ({ where }: { where: Where }) => ({
				_max: { streak: Math.max(0, ...rows.filter((row) => matches(row, where)).map((row) => row.streak)) || null }
			})),
			create: vi.fn(async ({ data }: { data: Row }) => void rows.push(data))
		},
		$queryRaw: vi.fn(),
		$transaction: vi.fn()
	};
	db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
	return db;
}

const setup = (rows: Row[] = [], legacy?: unknown) => ({ rows, attendance: createAttendance({ db: fakeDb(rows, legacy) as never }) });
const row = (key: string, streak: number, userId = 'u', guildId = 'g'): Row => ({ guildId, userId, day: day(key), streak });

beforeEach(() => {
	vi.useFakeTimers();
	// KST 2026-12-27 12:00
	vi.setSystemTime(new Date('2026-12-27T03:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('출석하기', () => {
	it('어제 출석했으면 이어지고, 하루라도 빠졌으면 1일부터예요', async () => {
		await expect(setup([row('2026-12-26', 3)]).attendance.checkIn('g', 'u')).resolves.toEqual({
			alreadyCheckedIn: false,
			streak: 4,
			previousBest: 3
		});
		await expect(setup([row('2026-12-25', 9)]).attendance.checkIn('g', 'u')).resolves.toEqual({
			alreadyCheckedIn: false,
			streak: 1,
			previousBest: 9
		});
	});

	it('KST 자정을 기준으로 하루에 한 번만 기록해요', async () => {
		const { attendance, rows } = setup([row('2026-12-26', 3)]);
		vi.setSystemTime(new Date('2026-12-26T14:59:00Z'));
		await expect(attendance.checkIn('g', 'u')).resolves.toMatchObject({ alreadyCheckedIn: true, streak: 3 });
		expect(rows).toHaveLength(1);
		vi.setSystemTime(new Date('2026-12-26T15:00:00Z'));
		await expect(attendance.hasCheckedIn('g', 'u')).resolves.toBe(false);
		await expect(attendance.checkIn('g', 'u')).resolves.toMatchObject({ alreadyCheckedIn: false, streak: 4 });
		await expect(attendance.hasCheckedIn('g', 'u')).resolves.toBe(true);
	});

	it('서버마다 따로 쌓아요', async () => {
		const { attendance } = setup([row('2026-12-26', 8, 'u', 'other')]);
		await expect(attendance.checkIn('g', 'u')).resolves.toMatchObject({ streak: 1 });
		await expect(attendance.checkIn('other', 'u')).resolves.toMatchObject({ streak: 9 });
	});

	it('서버를 나누기 전의 기록은 처음 출석한 서버에만 이어 줘요', async () => {
		const { attendance } = setup([], { streak: 20, day: '2026-12-26' });
		await expect(attendance.currentStreak('u', 'g')).resolves.toBe(20);
		await expect(attendance.checkIn('g', 'u')).resolves.toMatchObject({ streak: 21 });
		await expect(attendance.checkIn('other', 'u')).resolves.toMatchObject({ streak: 1 });
	});

	it('오늘 이미 예전 방식으로 출석했으면 일수를 하루 더 세지 않고, 끊긴 기록은 버려요', async () => {
		await expect(setup([], { streak: 20, day: '2026-12-27' }).attendance.checkIn('g', 'u')).resolves.toMatchObject({ streak: 20 });
		await expect(setup([], { streak: 20, day: '2026-12-20' }).attendance.checkIn('g', 'u')).resolves.toMatchObject({ streak: 1 });
	});
});

describe('기록 보기', () => {
	it('끊긴 연속 기록은 0일이고, 서버를 정하지 않으면 가장 긴 서버를 봐요', async () => {
		const { attendance } = setup([row('2026-12-20', 30), row('2026-12-26', 5, 'u', 'a'), row('2026-12-27', 2, 'u', 'b')]);
		await expect(attendance.currentStreak('u', 'g')).resolves.toBe(0);
		await expect(attendance.currentStreak('u', null)).resolves.toBe(5);
	});

	it('달력은 이번 달이면 오늘까지, 지난달이면 끝까지 보여줘요', async () => {
		const { attendance } = setup([row('2026-11-30', 1), row('2026-12-01', 2), row('2026-12-27', 1)]);
		await expect(attendance.monthOf('g', 'u', 2026, 11)).resolves.toEqual({
			year: 2026,
			month: 11,
			days: [1, 27],
			hasEarlier: true,
			isCurrent: true,
			lastDay: 27,
			streak: 1,
			best: 2
		});
		await expect(attendance.monthOf('g', 'u', 2026, 10)).resolves.toMatchObject({ days: [30], hasEarlier: false, isCurrent: false, lastDay: 30 });
	});

	it('순위에서는 끊긴 기록과 나간 멤버를 빼고, 5위 밖의 나도 찾아요', async () => {
		const members = Array.from({ length: 7 }, (_, i) => row('2026-12-27', 20 - i, `m${i}`));
		const { attendance } = setup([...members, row('2026-12-26', 19, 'm0'), row('2026-12-01', 99, 'old'), row('2026-12-26', 2)]);
		const { top, me } = await attendance.ranking('g', 'u', async (ids) => new Set(ids.filter((id) => id !== 'm1')));
		expect(top.map((entry) => entry.userId)).toEqual(['m0', 'm2', 'm3', 'm4', 'm5']);
		expect(top[0]!.streak).toBe(20);
		expect(me).toEqual({ rank: 7, streak: 2 });
	});
});

describe('배지', () => {
	it('일수에 맞는 배지와 다음 배지를 알려줘요', () => {
		expect([0, 1, 6, 7, 30, 100, 365].map(streakBadge)).toEqual(['', 'sprout', 'sprout', 'fire', 'flash', 'crown', 'gem']);
		expect([1, 7, 8, 365].map(isBadgeDay)).toEqual([false, true, false, true]);
		expect([1, 7, 364, 365].map(nextBadge)).toEqual([7, 30, 365, null]);
	});
});
