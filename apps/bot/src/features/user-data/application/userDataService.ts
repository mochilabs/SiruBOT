import { Prisma, type PrismaClient } from '@sirubot/prisma';
import type { MemoryCategory } from '@sirubot/utils';
import { MEMORY_CATEGORIES, parseMemoryMarkdown } from '@sirubot/utils';
import { UserMemoryStore, type UserMemoryDb } from '@sirubot/utils/privateData';

const userMemoryStore = new UserMemoryStore({ dbNull: Prisma.DbNull });

function asStoreDb(db: Pick<PrismaClient, 'userMemory'>): UserMemoryDb {
	return db as unknown as UserMemoryDb;
}

export interface UserDataSummary {
	memoryFacts: number;
	shortTermTurns: number;
	hasShortTermSummary: boolean;
	hasBirthday: boolean;
	hasIntro: boolean;
	ttsSettings: number;
	gameRecords: number;
	checkins: number;
	birthdayOptIns: number;
	giveawayEntries: number;
	playlists: number;
	eqPresets: number;
	listeningHistory: number;
	hasDashboardLogin: boolean;
}

export interface PurgeResult {
	memoryRows: number;
	shortTermCleared: boolean;
	profileRows: number;
	ttsRows: number;
	gameRecords: number;
	checkins: number;
	birthdayOptIns: number;
	giveawayEntries: number;
}

export async function summarizeUserData(db: PrismaClient, userId: string): Promise<UserDataSummary> {
	const [
		memory,
		profile,
		ttsSettings,
		gameRecords,
		checkins,
		birthdayOptIns,
		giveawayEntries,
		playlists,
		eqPresets,
		listeningHistory,
		dashboardLogin
	] = await Promise.all([
		userMemoryStore.read(asStoreDb(db), userId),
		db.user.findUnique({ where: { id: userId }, select: { birthMonth: true, birthDay: true, intro: true } }),
		db.ttsUserSetting.count({ where: { userId } }),
		db.gameRecord.count({ where: { userId } }),
		db.checkin.count({ where: { userId } }),
		db.birthdayOptIn.count({ where: { userId } }),
		db.giveawayEntry.count({ where: { userId } }),
		db.playlist.count({ where: { userId } }),
		db.userEqPreset.count({ where: { userId } }),
		db.guildTrackHistory.count({ where: { userId } }),
		db.userToken.count({ where: { userId } })
	]);

	const sections = parseMemoryMarkdown(typeof memory?.longTerm === 'string' ? memory.longTerm : '', { strictSections: false });
	const memoryFacts = MEMORY_CATEGORIES.reduce((sum, category: MemoryCategory) => sum + sections[category].length, 0);
	const shortTermTurns = Array.isArray(memory?.shortTerm) ? memory.shortTerm.length : 0;

	return {
		memoryFacts,
		shortTermTurns,
		hasShortTermSummary: Boolean(memory?.shortTermSummary),
		hasBirthday: profile?.birthMonth != null && profile?.birthDay != null,
		hasIntro: Boolean(profile?.intro),
		ttsSettings,
		gameRecords,
		checkins,
		birthdayOptIns,
		giveawayEntries,
		playlists,
		eqPresets,
		listeningHistory,
		hasDashboardLogin: dashboardLogin > 0
	};
}

export async function purgeUserData(db: PrismaClient, userId: string): Promise<PurgeResult> {
	return db.$transaction(async (tx) => {
		const memory = await userMemoryStore.read(asStoreDb(tx), userId);

		let memoryRows = 0;
		let shortTermCleared = false;
		if (memory) {
			shortTermCleared = (Array.isArray(memory.shortTerm) && memory.shortTerm.length > 0) || Boolean(memory.shortTermSummary);
			memoryRows = await userMemoryStore.update(asStoreDb(tx), userId, { longTerm: null, shortTerm: [], shortTermSummary: null });
		}

		const profileUpdate = await tx.user.updateMany({
			where: { id: userId },
			data: { birthMonth: null, birthDay: null, intro: null }
		});

		const tts = await tx.ttsUserSetting.deleteMany({ where: { userId } });
		const games = await tx.gameRecord.deleteMany({ where: { userId } });
		const checkins = await tx.checkin.deleteMany({ where: { userId } });
		const birthdayOptIns = await tx.birthdayOptIn.deleteMany({ where: { userId } });
		const giveaways = await tx.giveawayEntry.deleteMany({ where: { userId } });
		await tx.securityIncident.deleteMany({ where: { userId } });
		await tx.verifySession.deleteMany({ where: { userId } });

		return {
			memoryRows,
			shortTermCleared,
			profileRows: profileUpdate.count,
			ttsRows: tts.count,
			gameRecords: games.count,
			checkins: checkins.count,
			birthdayOptIns: birthdayOptIns.count,
			giveawayEntries: giveaways.count
		};
	});
}

export interface AccountDeletionResult {
	userRows: number;
	memoryRows: number;
	ttsRows: number;
	giveawayEntries: number;
	historyDetached: number;
	dashboardTokens: number;
}

/**
 * 탈퇴: 사용자 단위 데이터를 모두 지워요. User 삭제가 플레이리스트·EQ 프리셋·게임 전적·출석 기록·생일 축하 동의를 cascade로 지우고,
 * 서버 청취 기록은 서버 통계라 남기되 사용자 연결만 끊어요. 티켓과 채널 AI 대화 기록은 서버 소유 기록이라 여기서 지우지 않아요.
 */
export async function deleteAccountData(db: PrismaClient, userId: string): Promise<AccountDeletionResult> {
	return db.$transaction(async (tx) => {
		const history = await tx.guildTrackHistory.updateMany({ where: { userId }, data: { userId: null } });
		const memory = await tx.userMemory.deleteMany({ where: { userId } });
		const tts = await tx.ttsUserSetting.deleteMany({ where: { userId } });
		const giveaways = await tx.giveawayEntry.deleteMany({ where: { userId } });
		await tx.securityIncident.deleteMany({ where: { userId } });
		await tx.verifySession.deleteMany({ where: { userId } });
		const tokens = await tx.userToken.deleteMany({ where: { userId } });
		const user = await tx.user.deleteMany({ where: { id: userId } });
		return {
			userRows: user.count,
			memoryRows: memory.count,
			ttsRows: tts.count,
			giveawayEntries: giveaways.count,
			historyDetached: history.count,
			dashboardTokens: tokens.count
		};
	});
}
