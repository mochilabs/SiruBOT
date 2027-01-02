import type { PrismaClient } from '@sirubot/prisma';
import { sanitizeIntents, type OnboardingIntentId } from '@sirubot/utils/onboarding';

export const FRESH_JOIN_WINDOW_MS = 10 * 60_000;

const BACKFILL_BATCH = 1_000;

export type JoinKind = 'first' | 'rejoin' | 'skip';

export interface GuildLifecycleDeps {
	db: Pick<PrismaClient, 'guildLifecycle'>;
}

export interface GuildOnboarding {
	intents: OnboardingIntentId[];
	welcomeChannelId: string | null;
	welcomeMessageId: string | null;
}

export interface PresentGuild {
	id: string;
	joinedAt: Date | null;
}

export interface GuildLifecycleService {
	recordJoin(guildId: string, botJoinedAt: Date | null, now?: Date): Promise<JoinKind>;
	backfillPresent(guilds: readonly PresentGuild[], seenAt: Date): Promise<number>;
	markOnboarded(guildId: string, at?: Date): Promise<void>;
	recordLeave(guildId: string, at?: Date): Promise<void>;
	markFirstUse(guildIds: readonly string[], at: Date): Promise<void>;
	setIntents(guildId: string, intents: readonly OnboardingIntentId[], at?: Date): Promise<void>;
	getOnboarding(guildId: string): Promise<GuildOnboarding>;
	setWelcomeMessage(guildId: string, channelId: string | null, messageId: string | null): Promise<void>;
}

export function isFreshJoin(botJoinedAt: Date | null, now: Date): boolean {
	return botJoinedAt === null || now.getTime() - botJoinedAt.getTime() <= FRESH_JOIN_WINDOW_MS;
}

const isUniqueViolation = (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

export function createGuildLifecycleService(deps: GuildLifecycleDeps): GuildLifecycleService {
	const { db } = deps;
	return {
		async recordJoin(guildId, botJoinedAt, now = new Date()) {
			const fresh = isFreshJoin(botJoinedAt, now);
			try {
				await db.guildLifecycle.create({ data: { guildId, joinedAt: now, joinCount: 1 } });
				return fresh ? 'first' : 'skip';
			} catch (error) {
				if (!isUniqueViolation(error)) throw error;
			}
			const reopened = await db.guildLifecycle.updateMany({
				where: { guildId, leftAt: { not: null } },
				data: { joinedAt: now, leftAt: null, joinCount: { increment: 1 } }
			});
			return reopened.count === 1 && fresh ? 'rejoin' : 'skip';
		},

		// 대시보드는 이 행으로 설치 여부를 판단해요. 행이 생기기 전부터 있던 서버와, 봇이 꺼진 사이 들어온 서버를 채워요.
		// seenAt 뒤에 기록된 퇴장은 목록을 읽은 다음 나간 서버라 되돌리지 않아요.
		async backfillPresent(guilds, seenAt) {
			let changed = 0;
			for (let start = 0; start < guilds.length; start += BACKFILL_BATCH) {
				const batch = guilds.slice(start, start + BACKFILL_BATCH);
				const created = await db.guildLifecycle.createMany({
					data: batch.map(({ id, joinedAt }) => ({ guildId: id, joinedAt: joinedAt ?? seenAt, joinCount: 1 })),
					skipDuplicates: true
				});
				const reopened = await db.guildLifecycle.updateMany({
					where: { guildId: { in: batch.map(({ id }) => id) }, leftAt: { lt: seenAt } },
					data: { leftAt: null, joinCount: { increment: 1 } }
				});
				changed += created.count + reopened.count;
			}
			return changed;
		},

		async markOnboarded(guildId, at = new Date()) {
			await db.guildLifecycle.updateMany({ where: { guildId }, data: { onboardedAt: at } });
		},

		async recordLeave(guildId, at = new Date()) {
			// 배포 전부터 있던 서버는 행이 없어 upsert로 나간 기록을 만들어 둬요.
			await db.guildLifecycle.upsert({
				where: { guildId },
				create: { guildId, joinedAt: at, leftAt: at, joinCount: 1 },
				update: { leftAt: at, dataPurgedAt: null }
			});
		},

		async markFirstUse(guildIds, at) {
			if (guildIds.length === 0) return;
			await db.guildLifecycle.updateMany({ where: { guildId: { in: [...guildIds] }, firstUseAt: null }, data: { firstUseAt: at } });
		},

		async setIntents(guildId, intents, at = new Date()) {
			const picked = sanitizeIntents(intents);
			await db.guildLifecycle.upsert({
				where: { guildId },
				create: { guildId, joinedAt: at, joinCount: 1, intents: picked, intentsSetAt: at },
				update: { intents: picked, intentsSetAt: at }
			});
		},

		async getOnboarding(guildId) {
			const row = await db.guildLifecycle.findUnique({
				where: { guildId },
				select: { intents: true, welcomeChannelId: true, welcomeMessageId: true }
			});
			return {
				intents: sanitizeIntents(row?.intents),
				welcomeChannelId: row?.welcomeChannelId ?? null,
				welcomeMessageId: row?.welcomeMessageId ?? null
			};
		},

		async setWelcomeMessage(guildId, channelId, messageId) {
			await db.guildLifecycle.updateMany({ where: { guildId }, data: { welcomeChannelId: channelId, welcomeMessageId: messageId } });
		}
	};
}
