import type { PrismaClient } from '@sirubot/prisma';
import { TICKET_TRANSCRIPT_BUCKET } from '@sirubot/utils';
import { SECURITY_EVIDENCE_DAYS } from '@sirubot/utils/security';
import { getLogger } from '../utils/logger.ts';
import { scheduleDailyKst } from '../utils/scheduleDailyKst.ts';

const logger = getLogger('data-retention');

export const GUILD_DATA_RETENTION_DAYS = 30;
export const CHANNEL_CHAT_HISTORY_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const PURGE_BATCH = 50;
const EXTERNAL_TIMEOUT_MS = 15_000;

export type RetentionDb = Pick<
	PrismaClient,
	| '$transaction'
	| 'guild'
	| 'guildAsset'
	| 'ticket'
	| 'channelChatHistory'
	| 'ttsUserSetting'
	| 'ttsPronunciation'
	| 'scheduledJob'
	| 'socialSubscription'
	| 'guildLifecycle'
	| 'securityIncident'
	| 'verifySession'
>;

export interface GuildPurgeDeps {
	deleteStorageObject: (bucket: string, key: string) => Promise<void>;
	/** notifier가 웹후크까지 지워요. 실패하면 false를 돌려주고, 그때는 DB 행만 지워요. */
	deleteSocialSubscriptions: (guildId: string) => Promise<boolean>;
}

export interface GuildPurgeResult {
	storageObjects: number;
	socialViaNotifier: boolean;
}

/**
 * 서버 한 곳의 데이터를 모두 지워요. 스토리지 파일을 먼저 지우고, 하나라도 실패하면 DB를 건드리지 않아
 * 다음 실행에서 같은 키로 다시 시도할 수 있게 해요. 집계용 RecordingDailyPlay와 GuildLifecycle은 남겨요.
 */
export async function purgeGuildData(db: RetentionDb, guildId: string, deps: GuildPurgeDeps): Promise<GuildPurgeResult> {
	const [assets, tickets] = await Promise.all([
		db.guildAsset.findMany({ where: { guildId }, select: { bucket: true, key: true } }),
		db.ticket.findMany({ where: { guildId, transcriptKey: { not: null } }, select: { transcriptKey: true } })
	]);
	const objects = [
		...assets.map((asset) => ({ bucket: asset.bucket, key: asset.key })),
		...tickets.flatMap((ticket) => (ticket.transcriptKey ? [{ bucket: TICKET_TRANSCRIPT_BUCKET, key: ticket.transcriptKey }] : []))
	];
	for (const object of objects) await deps.deleteStorageObject(object.bucket, object.key);

	const socialViaNotifier = await deps.deleteSocialSubscriptions(guildId);

	await db.$transaction([
		db.socialSubscription.deleteMany({ where: { guildId } }),
		db.channelChatHistory.deleteMany({ where: { guildId } }),
		db.ttsUserSetting.deleteMany({ where: { guildId } }),
		db.ttsPronunciation.deleteMany({ where: { guildId } }),
		db.scheduledJob.deleteMany({ where: { guildId } }),
		db.guild.deleteMany({ where: { id: guildId } })
	]);

	return { storageObjects: objects.length, socialViaNotifier };
}

export interface RetentionRunResult {
	purgedGuilds: number;
	failedGuilds: number;
	chatHistoryRows: number;
	securityIncidents: number;
}

export async function runDataRetention(db: RetentionDb, deps: GuildPurgeDeps, now = new Date()): Promise<RetentionRunResult> {
	const guildCutoff = new Date(now.getTime() - GUILD_DATA_RETENTION_DAYS * DAY_MS);
	const candidates = await db.guildLifecycle.findMany({
		where: { leftAt: { lt: guildCutoff }, dataPurgedAt: null },
		select: { guildId: true },
		take: PURGE_BATCH
	});

	let purgedGuilds = 0;
	let failedGuilds = 0;
	for (const { guildId } of candidates) {
		try {
			await purgeGuildData(db, guildId, deps);
			// 정리 도중 다시 들어온 서버(leftAt=null)는 표시하지 않아요.
			await db.guildLifecycle.updateMany({ where: { guildId, leftAt: { lt: guildCutoff } }, data: { dataPurgedAt: now } });
			purgedGuilds++;
		} catch (error) {
			failedGuilds++;
			logger.warn(`나간 서버 데이터 정리 실패 (guild ${guildId}): ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	const chatCutoff = new Date(now.getTime() - CHANNEL_CHAT_HISTORY_RETENTION_DAYS * DAY_MS);
	const chat = await db.channelChatHistory.deleteMany({ where: { updatedAt: { lt: chatCutoff } } });

	const incidentCutoff = new Date(now.getTime() - SECURITY_EVIDENCE_DAYS * DAY_MS);
	const incidents = await db.securityIncident.deleteMany({ where: { createdAt: { lt: incidentCutoff } } });

	await db.verifySession.deleteMany({ where: { expiresAt: { lt: now } } });

	return { purgedGuilds, failedGuilds, chatHistoryRows: chat.count, securityIncidents: incidents.count };
}

export interface ExternalPurgeConfig {
	storageUrl?: string;
	storageAuthKey?: string;
	notifierUrl?: string;
	notifierAuthKey?: string;
	fetchFn?: typeof fetch;
}

function encodeKeyPath(key: string): string {
	return key
		.split('/')
		.map((segment) => encodeURIComponent(segment))
		.join('/');
}

export function createGuildPurgeDeps(config: ExternalPurgeConfig): GuildPurgeDeps {
	const fetchFn = config.fetchFn ?? fetch;
	const storageBase = config.storageUrl?.replace(/\/+$/, '');
	const notifierBase = config.notifierUrl?.replace(/\/+$/, '');
	return {
		async deleteStorageObject(bucket, key) {
			if (!storageBase || !config.storageAuthKey) throw new Error('스토리지가 설정되지 않아 파일을 지울 수 없어요.');
			const res = await fetchFn(`${storageBase}/${encodeURIComponent(bucket)}/${encodeKeyPath(key)}`, {
				method: 'DELETE',
				headers: { authorization: config.storageAuthKey },
				signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS)
			});
			if (!res.ok && res.status !== 404) throw new Error(`스토리지 삭제 실패 (${res.status}) ${bucket}/${key}`);
		},
		async deleteSocialSubscriptions(guildId) {
			if (!notifierBase || !config.notifierAuthKey) return false;
			try {
				const res = await fetchFn(`${notifierBase}/v1/guilds/${encodeURIComponent(guildId)}/social/subscriptions`, {
					method: 'DELETE',
					headers: { authorization: config.notifierAuthKey },
					signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS)
				});
				return res.ok;
			} catch {
				return false;
			}
		}
	};
}

interface RetentionStats {
	lastRunAt: number | null;
	lastResult: RetentionRunResult | null;
	nextRunAt: number | null;
}

const stats: RetentionStats = { lastRunAt: null, lastResult: null, nextRunAt: null };

export function dataRetentionStatus(): RetentionStats {
	return { ...stats };
}

export function startDataRetentionScheduler(db: RetentionDb | null, deps: GuildPurgeDeps, options: { at: string }): () => void {
	if (!db) {
		logger.warn('data retention disabled (no DB)');
		return () => {};
	}

	return scheduleDailyKst({
		at: options.at,
		fallback: { hour: 4, minute: 0 },
		onScheduled: (nextRunAt) => {
			stats.nextRunAt = nextRunAt;
		},
		run: () =>
			runDataRetention(db, deps)
				.then((result) => {
					stats.lastRunAt = Date.now();
					stats.lastResult = result;
					if (result.purgedGuilds || result.failedGuilds || result.chatHistoryRows || result.securityIncidents) {
						logger.info(
							`data retention: 서버 ${result.purgedGuilds}곳 정리, 실패 ${result.failedGuilds}곳, 오래된 채널 대화 기록 ${result.chatHistoryRows}개, 보안 기록 ${result.securityIncidents}개 삭제`
						);
					}
				})
				.catch((error: unknown) => logger.error('data retention run failed:', String(error)))
	});
}
