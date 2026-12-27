import type { Prisma, PrismaClient } from '@sirubot/prisma';
import { emoji } from '@sirubot/utils';
import { activeStreak, parseLegacyCheckin, type CheckinDay } from '@sirubot/utils/checkin';
import { DAY_MS, kstDay } from '@sirubot/utils/kst';

const RANKING_SIZE = 5;
/** 디스코드가 한 번에 찾아 주는 멤버 수예요. */
const MEMBER_BATCH = 100;
/** 이보다 아래 순위는 찾지 않아요. */
const MAX_RANKED = 500;

const BADGES = [
	{ days: 1, icon: 'sprout' },
	{ days: 7, icon: 'fire' },
	{ days: 30, icon: 'flash' },
	{ days: 100, icon: 'crown' },
	{ days: 365, icon: 'gem' }
] as const;

export function streakBadge(streak: number): string {
	const badge = BADGES.findLast(({ days }) => streak >= days);
	return badge ? emoji(badge.icon) : '';
}

/** 1일은 누구나 받아서 축하하지 않아요. */
export const isBadgeDay = (streak: number): boolean => streak > 1 && BADGES.some(({ days }) => days === streak);

export const nextBadge = (streak: number): number | null => BADGES.find(({ days }) => days > streak)?.days ?? null;

export interface CheckinResult {
	alreadyCheckedIn: boolean;
	streak: number;
	/** 이 서버에서 오늘 전까지 가장 길었던 기록이에요. 처음 출석했으면 0이에요. */
	previousBest: number;
}

export interface CheckinMonth {
	year: number;
	/** 0부터 세요. */
	month: number;
	days: number[];
	hasEarlier: boolean;
	isCurrent: boolean;
	/** 이번 달이면 오늘, 지난달이면 그달의 마지막 날이에요. */
	lastDay: number;
	streak: number;
	best: number;
}

export interface CheckinRanking {
	top: { userId: string; streak: number }[];
	me: { rank: number; streak: number } | null;
}

export interface AttendanceDeps {
	db: PrismaClient;
}

type Db = Pick<Prisma.TransactionClient, 'checkin' | 'gameRecord'>;

const yesterdayOf = (today: Date) => new Date(today.getTime() - DAY_MS);

export function createAttendance({ db }: AttendanceDeps) {
	const lastIn = (client: Db, guildId: string, userId: string): Promise<CheckinDay | null> =>
		client.checkin.findFirst({ where: { guildId, userId }, orderBy: { day: 'desc' }, select: { day: true, streak: true } });

	/** 서버를 나누기 전의 기록이에요. 어느 서버에서든 새로 출석한 뒤에는 쓰지 않아요. */
	async function unclaimedLegacy(client: Db, userId: string): Promise<CheckinDay | null> {
		if (await client.checkin.findFirst({ where: { userId }, select: { day: true } })) return null;
		const record = await client.gameRecord.findFirst({
			where: { userId, game: 'attendance' },
			orderBy: { playedAt: 'desc' },
			select: { meta: true }
		});
		return parseLegacyCheckin(record?.meta);
	}

	const bestIn = async (client: Db, guildId: string, userId: string): Promise<number> =>
		(await client.checkin.aggregate({ where: { guildId, userId }, _max: { streak: true } }))._max.streak ?? 0;

	async function hasCheckedIn(guildId: string, userId: string): Promise<boolean> {
		const key = { guildId, userId, day: kstDay() };
		return (await db.checkin.findUnique({ where: { guildId_userId_day: key }, select: { day: true } })) !== null;
	}

	async function checkIn(guildId: string, userId: string): Promise<CheckinResult> {
		const today = kstDay();
		return db.$transaction(async (tx) => {
			// upsert는 처음 쓰는 사람이 연달아 누르면 서로 먼저 만들려다 실패해요.
			await tx.guild.createMany({ data: { id: guildId }, skipDuplicates: true });
			await tx.user.createMany({ data: { id: userId }, skipDuplicates: true });
			// 두 서버에서 동시에 출석해도 예전 기록을 한 곳에만 이어 주려고 사용자 단위로 줄을 세워요.
			await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

			const last = await lastIn(tx, guildId, userId);
			const previousBest = await bestIn(tx, guildId, userId);
			if (last?.day.getTime() === today.getTime()) return { alreadyCheckedIn: true, streak: last.streak, previousBest };

			const legacy = last ? null : await unclaimedLegacy(tx, userId);
			const streak = legacy?.day.getTime() === today.getTime() ? legacy.streak : activeStreak(last ?? legacy, today) + 1;
			await tx.checkin.create({ data: { guildId, userId, day: today, streak } });
			return { alreadyCheckedIn: false, streak, previousBest };
		});
	}

	/** 서버가 없으면 가장 길게 이어 가는 서버의 기록이에요. */
	async function currentStreak(userId: string, guildId: string | null): Promise<number> {
		const today = kstDay();
		const last = guildId
			? await lastIn(db, guildId, userId)
			: await db.checkin.findFirst({
					where: { userId, day: { gte: yesterdayOf(today) } },
					orderBy: { streak: 'desc' },
					select: { day: true, streak: true }
				});
		return activeStreak(last ?? (await unclaimedLegacy(db, userId)), today);
	}

	async function monthOf(guildId: string, userId: string, year: number, month: number): Promise<CheckinMonth> {
		const today = kstDay();
		const first = new Date(Date.UTC(year, month, 1));
		const next = new Date(Date.UTC(year, month + 1, 1));
		const [rows, earlier, last, best] = await Promise.all([
			db.checkin.findMany({ where: { guildId, userId, day: { gte: first, lt: next } }, orderBy: { day: 'asc' }, select: { day: true } }),
			db.checkin.findFirst({ where: { guildId, userId, day: { lt: first } }, select: { day: true } }),
			lastIn(db, guildId, userId),
			bestIn(db, guildId, userId)
		]);
		const isCurrent = next.getTime() > today.getTime();
		return {
			year,
			month,
			days: rows.map(({ day }) => day.getUTCDate()),
			hasEarlier: earlier !== null,
			isCurrent,
			lastDay: isCurrent ? today.getUTCDate() : new Date(next.getTime() - DAY_MS).getUTCDate(),
			streak: activeStreak(last, today),
			best
		};
	}

	/** 지금 이어 가는 멤버만 세요. 서버를 나간 멤버는 기록이 남아 있어도 빼요. */
	async function ranking(guildId: string, userId: string, stillHere: (userIds: string[]) => Promise<ReadonlySet<string>>): Promise<CheckinRanking> {
		const rows = await db.checkin.findMany({
			where: { guildId, day: { gte: yesterdayOf(kstDay()) } },
			orderBy: [{ streak: 'desc' }, { userId: 'asc' }],
			// 어제와 오늘 모두 출석한 멤버는 두 줄이에요.
			take: MAX_RANKED * 2,
			select: { userId: true, streak: true }
		});
		const longest = new Map<string, number>();
		for (const row of rows) if (!longest.has(row.userId)) longest.set(row.userId, row.streak);

		const active = [...longest].map(([id, streak]) => ({ userId: id, streak }));
		const top: CheckinRanking['top'] = [];
		let rank = 0;
		let me: CheckinRanking['me'] = null;
		for (let start = 0; start < active.length && (top.length < RANKING_SIZE || (!me && longest.has(userId))); start += MEMBER_BATCH) {
			const batch = active.slice(start, start + MEMBER_BATCH);
			const here = await stillHere(batch.map((entry) => entry.userId));
			for (const entry of batch) {
				if (!here.has(entry.userId)) continue;
				rank += 1;
				if (top.length < RANKING_SIZE) top.push(entry);
				if (entry.userId === userId) me = { rank, streak: entry.streak };
			}
		}
		return { top, me };
	}

	return { hasCheckedIn, checkIn, currentStreak, monthOf, ranking };
}

export type Attendance = ReturnType<typeof createAttendance>;
