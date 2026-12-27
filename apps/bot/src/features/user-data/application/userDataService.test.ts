import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@sirubot/prisma';
import { deleteAccountData, purgeUserData, summarizeUserData } from './userDataService.ts';

function makeMockDb(overrides: {
	memory?: { userId?: string; longTerm?: unknown; shortTerm?: unknown; shortTermSummary?: string | null } | null;
	profile?: { birthMonth: number | null; birthDay: number | null; intro: string | null } | null;
	ttsCount?: number;
	gameCount?: number;
	optInCount?: number;
	giveawayCount?: number;
}) {
	const userMemoryUpdate = vi.fn().mockResolvedValue({ count: 1 });
	const userUpdateMany = vi.fn().mockResolvedValue({ count: overrides.profile ? 1 : 0 });
	const ttsDeleteMany = vi.fn().mockResolvedValue({ count: overrides.ttsCount ?? 0 });
	const gameDeleteMany = vi.fn().mockResolvedValue({ count: overrides.gameCount ?? 0 });

	const db: Record<string, unknown> = {
		userMemory: {
			findUnique: vi.fn().mockResolvedValue(overrides.memory ?? null),
			updateMany: userMemoryUpdate,
			deleteMany: vi.fn().mockResolvedValue({ count: overrides.memory ? 1 : 0 })
		},
		user: {
			findUnique: vi.fn().mockResolvedValue(overrides.profile ?? null),
			updateMany: userUpdateMany,
			deleteMany: vi.fn().mockResolvedValue({ count: overrides.profile ? 1 : 0 })
		},
		playlist: { count: vi.fn().mockResolvedValue(2) },
		userEqPreset: { count: vi.fn().mockResolvedValue(1) },
		guildTrackHistory: { count: vi.fn().mockResolvedValue(9), updateMany: vi.fn().mockResolvedValue({ count: 9 }) },
		userToken: { count: vi.fn().mockResolvedValue(1), deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
		ttsUserSetting: {
			count: vi.fn().mockResolvedValue(overrides.ttsCount ?? 0),
			deleteMany: ttsDeleteMany
		},
		gameRecord: {
			count: vi.fn().mockResolvedValue(overrides.gameCount ?? 0),
			deleteMany: gameDeleteMany
		},
		checkin: { count: vi.fn().mockResolvedValue(12), deleteMany: vi.fn().mockResolvedValue({ count: 12 }) },
		birthdayOptIn: {
			count: vi.fn().mockResolvedValue(overrides.optInCount ?? 0),
			deleteMany: vi.fn().mockResolvedValue({ count: overrides.optInCount ?? 0 })
		},
		verifySession: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
		securityIncident: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
		giveawayEntry: {
			count: vi.fn().mockResolvedValue(overrides.giveawayCount ?? 0),
			deleteMany: vi.fn().mockResolvedValue({ count: overrides.giveawayCount ?? 0 })
		}
	};
	db.$transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db));

	return {
		db: db as unknown as PrismaClient,
		transaction: db.$transaction as ReturnType<typeof vi.fn>,
		raw: db as Record<string, Record<string, ReturnType<typeof vi.fn>>>,
		userMemoryUpdate,
		userUpdateMany,
		ttsDeleteMany,
		gameDeleteMany
	};
}

describe('userDataService', () => {
	it('summarizeUserData는 단기 기억 롤링 요약 유무까지 포함해 집계해요', async () => {
		const { db } = makeMockDb({
			memory: {
				longTerm: '# MEMORY.md\n\n## Facts\n- 고양이를 키워요\n',
				shortTerm: [{ q: '안녕', a: '안녕하세요' }],
				shortTermSummary: '이전 대화 요약'
			},
			profile: { birthMonth: 5, birthDay: 10, intro: '반가워요' },
			ttsCount: 2,
			gameCount: 7,
			optInCount: 3,
			giveawayCount: 4
		});

		const summary = await summarizeUserData(db, 'user-1');
		expect(summary).toEqual({
			memoryFacts: 1,
			shortTermTurns: 1,
			hasShortTermSummary: true,
			hasBirthday: true,
			hasIntro: true,
			ttsSettings: 2,
			gameRecords: 7,
			checkins: 12,
			birthdayOptIns: 3,
			giveawayEntries: 4,
			playlists: 2,
			eqPresets: 1,
			listeningHistory: 9,
			hasDashboardLogin: true
		});
	});

	it('purgeUserData는 장기·단기 기억과 함께 shortTermSummary도 null로 지워요', async () => {
		const { db, userMemoryUpdate } = makeMockDb({
			memory: {
				userId: 'user-1',
				shortTerm: [],
				shortTermSummary: '남아 있으면 안 되는 요약'
			},
			profile: { birthMonth: 1, birthDay: 1, intro: 'hi' },
			ttsCount: 1,
			gameCount: 3,
			optInCount: 1,
			giveawayCount: 2
		});

		const result = await purgeUserData(db, 'user-1');
		expect(userMemoryUpdate).toHaveBeenCalledWith({
			where: { userId: 'user-1' },
			data: expect.objectContaining({ longTerm: Prisma.DbNull, shortTermSummary: null })
		});
		const written = userMemoryUpdate.mock.calls[0]![0].data.shortTerm;
		expect(written === null || Array.isArray(written) || typeof written === 'object').toBe(true);
		expect(result).toEqual({
			memoryRows: 1,
			shortTermCleared: true,
			profileRows: 1,
			ttsRows: 1,
			gameRecords: 3,
			checkins: 12,
			birthdayOptIns: 1,
			giveawayEntries: 2
		});
	});

	it('deleteAccountData는 한 트랜잭션에서 계정·로그인 토큰을 지우고 청취 기록 연결을 끊어요', async () => {
		const { db, raw, transaction } = makeMockDb({
			memory: { userId: 'user-1' },
			profile: { birthMonth: null, birthDay: null, intro: null },
			ttsCount: 2,
			giveawayCount: 1
		});

		const result = await deleteAccountData(db, 'user-1');

		expect(transaction).toHaveBeenCalledTimes(1);
		expect(raw.guildTrackHistory.updateMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, data: { userId: null } });
		expect(raw.userToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
		expect(raw.userMemory.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
		expect(raw.user.deleteMany).toHaveBeenCalledWith({ where: { id: 'user-1' } });
		expect(result).toEqual({ userRows: 1, memoryRows: 1, ttsRows: 2, giveawayEntries: 1, historyDetached: 9, dashboardTokens: 1 });
	});

	it('purgeUserData는 트랜잭션 안에서 실행돼요', async () => {
		const { db, transaction } = makeMockDb({});
		await purgeUserData(db, 'user-1');
		expect(transaction).toHaveBeenCalledTimes(1);
	});
});
