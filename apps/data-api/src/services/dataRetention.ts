import type { PrismaClient } from '@sirubot/prisma';
import { TICKET_TRANSCRIPT_BUCKET } from '@sirubot/utils';
import { SECURITY_EVIDENCE_DAYS } from '@sirubot/utils/security';
import { sharedCache } from '../utils/cache.ts';
import { getLogger } from '../utils/logger.ts';
import { scheduleDailyKst } from '../utils/scheduleDailyKst.ts';

const logger = getLogger('data-retention');

export const GUILD_DATA_RETENTION_DAYS = 30;
export const CHANNEL_CHAT_HISTORY_RETENTION_DAYS = 90;
export const SOCIAL_EVENT_LOG_RETENTION_DAYS = 30;
export const SCHEDULED_JOB_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const PURGE_BATCH = 50;
const PRUNE_BATCH = 5_000;
const STORAGE_DELETE_CONCURRENCY = 5;
const RETENTION_LOCK_KEY = 'sirubot:data-retention:lock';
const RETENTION_LOCK_TTL_SECONDS = 45 * 60;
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
	| 'socialEventLog'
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

async function mapWithConcurrency<T>(items: readonly T[], concurrency: number, fn: (item: T) => Promise<void>): Promise<void> {
	if (items.length === 0) return;
	let nextIndex = 0;
	let firstError: unknown = null;
	const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
		while (firstError === null) {
			const index = nextIndex++;
			if (index >= items.length) return;
			try {
				await fn(items[index]!);
			} catch (error) {
				firstError ??= error;
			}
		}
	});
	await Promise.all(workers);
	if (firstError !== null) throw firstError;
}

async function pruneInBatches(
	fetchBatch: (take: number) => Promise<{ id: string }[]>,
	deleteBatch: (ids: string[]) => Promise<{ count: number }>
): Promise<number> {
	let total = 0;
	for (;;) {
		const rows = await fetchBatch(PRUNE_BATCH);
		if (rows.length === 0) break;
		const { count } = await deleteBatch(rows.map((row) => row.id));
		total += count;
		if (rows.length < PRUNE_BATCH) break;
	}
	return total;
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
	await mapWithConcurrency(objects, STORAGE_DELETE_CONCURRENCY, (object) => deps.deleteStorageObject(object.bucket, object.key));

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
	socialEventLogs: number;
	scheduledJobs: number;
}

export async function runDataRetention(db: RetentionDb, deps: GuildPurgeDeps, now = new Date()): Promise<RetentionRunResult> {
	const guildCutoff = new Date(now.getTime() - GUILD_DATA_RETENTION_DAYS * DAY_MS);
	const candidates = await db.guildLifecycle.findMany({
		where: { leftAt: { lt: guildCutoff }, dataPurgedAt: null },
		orderBy: { leftAt: 'asc' },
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

	const socialCutoff = new Date(now.getTime() - SOCIAL_EVENT_LOG_RETENTION_DAYS * DAY_MS);
	const socialEventLogs = await pruneInBatches(
		(take) =>
			db.socialEventLog.findMany({
				where: { deliveredAt: { lt: socialCutoff } },
				orderBy: { id: 'asc' },
				select: { id: true },
				take
			}),
		(ids) => db.socialEventLog.deleteMany({ where: { id: { in: ids } } })
	);

	const jobCutoff = new Date(now.getTime() - SCHEDULED_JOB_RETENTION_DAYS * DAY_MS);
	const scheduledJobs = await pruneInBatches(
		(take) =>
			db.scheduledJob.findMany({
				where: { status: { in: ['done', 'failed'] }, updatedAt: { lt: jobCutoff } },
				orderBy: { id: 'asc' },
				select: { id: true },
				take
			}),
		(ids) => db.scheduledJob.deleteMany({ where: { id: { in: ids } } })
	);

	return {
		purgedGuilds,
		failedGuilds,
		chatHistoryRows: chat.count,
		securityIncidents: incidents.count,
		socialEventLogs,
		scheduledJobs
	};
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
	failures: number;
	lastError: string | null;
	lastFailedAt: number | null;
}

const stats: RetentionStats = { lastRunAt: null, lastResult: null, nextRunAt: null, failures: 0, lastError: null, lastFailedAt: null };

export function dataRetentionStatus(): RetentionStats {
	return { ...stats };
}

export async function runScheduledDataRetention(db: RetentionDb, deps: GuildPurgeDeps): Promise<RetentionRunResult | null> {
	const acquired = await sharedCache.acquireLock(RETENTION_LOCK_KEY, RETENTION_LOCK_TTL_SECONDS, { failClosedWhenConfigured: true });
	if (!acquired) {
		logger.debug('data retention is already running on another replica (or Redis unavailable), skipping this pass');
		return null;
	}
	try {
		const result = await runDataRetention(db, deps);
		stats.lastRunAt = Date.now();
		stats.lastResult = result;
		if (result.failedGuilds > 0) {
			stats.failures += result.failedGuilds;
			stats.lastFailedAt = Date.now();
			stats.lastError = `${result.failedGuilds} guild purge(s) failed`;
		}
		if (
			result.purgedGuilds ||
			result.failedGuilds ||
			result.chatHistoryRows ||
			result.securityIncidents ||
			result.socialEventLogs ||
			result.scheduledJobs
		) {
			logger.info(
				`data retention: 서버 ${result.purgedGuilds}곳 정리, 실패 ${result.failedGuilds}곳, 채널 대화 ${result.chatHistoryRows}개, 보안 ${result.securityIncidents}개, 소셜 로그 ${result.socialEventLogs}개, 예약 작업 ${result.scheduledJobs}개 삭제`
			);
		}
		return result;
	} catch (error: unknown) {
		stats.failures++;
		stats.lastFailedAt = Date.now();
		stats.lastError = error instanceof Error ? error.message : String(error);
		logger.error('data retention run failed:', stats.lastError);
		return null;
	}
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
		run: () => runScheduledDataRetention(db, deps)
	});
}
