import { Prisma, type PrismaClient } from '@sirubot/prisma';
import {
	MEMORY_CATEGORIES,
	countMarkdownEntries,
	createEmptyMemorySections,
	hasMemoryEntries,
	parseMemoryMarkdown,
	renderMemoryMarkdown,
	stripCodeFences,
	type MemoryCategory,
	type MemorySections
} from '@sirubot/utils';
import { UserMemoryStore, type UserMemoryDb } from '@sirubot/utils/privateData';
import { getLogger } from '../utils/logger.ts';
import { sharedCache } from '../utils/cache.ts';
import { scheduleDailyKst } from '../utils/scheduleDailyKst.ts';
import type { TranslationProvider } from '../providers/translate.ts';

const logger = getLogger('memory-tidy');

const userMemoryStore = new UserMemoryStore({ dbNull: Prisma.DbNull });

function asStoreDb(db: PrismaClient): UserMemoryDb {
	return db as unknown as UserMemoryDb;
}

const TIDY_USER_DELAY_MS = 1500;
const LONG_TERM_MAX = 40;
const MEMORY_TIDY_PROMPT = [
	'당신은 장기 기억 파일(MEMORY.md)을 관리하는 정리 담당이에요. 입력된 파일을 검토해 정리한 파일 전체를 출력해요.',
	'할 일:',
	'- 내용이 같은 항목은 하나로 병합해요 (날짜 표기는 유지하거나 더 최신으로 바꿔요).',
	'- 섹션 배정이 어긋난 항목만 옮겨요: 사실은 Facts, 선호는 Preferences, 약속·미결은 Commitments.',
	'- 명백히 지난 시점 정보의 표기는 고칠 수 있지만, 원문에 없는 새 사실을 지어내지 않아요.',
	'규칙:',
	'- 형식 유지: "# MEMORY.md" 제목 + 안내 주석 + "## Facts" / "## Preferences" / "## Commitments" 헤더 (섹션이 비어도 헤더 유지)',
	'- 항목은 한 줄 불릿("- ...")으로, 총 40개 이하',
	'- 불릿 외 다른 텍스트·설명·코드 펜스를 붙이지 않고 파일 본문만 출력해요.'
].join('\n');

interface MemoryTidyStats {
	lastRunAt: number | null;
	lastRunUsers: number;
	lastRunOk: number;
	lastRunRejected: number;
	lastRunFailed: number;
	running: boolean;
	nextRunAt: number | null;
}

const stats: MemoryTidyStats = {
	lastRunAt: null,
	lastRunUsers: 0,
	lastRunOk: 0,
	lastRunRejected: 0,
	lastRunFailed: 0,
	running: false,
	nextRunAt: null
};

export function memoryTidyStatus(): MemoryTidyStats {
	return { ...stats };
}

function tidyOutputValid(original: string, output: string): boolean {
	if (!output.includes('# MEMORY.md')) return false;
	if (!output.includes('## Facts') || !output.includes('## Preferences') || !output.includes('## Commitments')) return false;
	const before = countMarkdownEntries(original);
	const after = countMarkdownEntries(output);
	if (before > 0 && after < Math.ceil(before * 0.4)) return false;
	return after > 0 || before === 0;
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export function capMemorySections(sections: MemorySections): void {
	let total = MEMORY_CATEGORIES.reduce((sum, category) => sum + sections[category].length, 0);
	if (total <= LONG_TERM_MAX) return;
	for (const category of MEMORY_CATEGORIES) {
		while (sections[category].length > 0 && total > LONG_TERM_MAX) {
			sections[category].shift();
			total--;
		}
		if (total <= LONG_TERM_MAX) break;
	}
}

function legacyToMarkdown(items: unknown[]): string {
	const sections = createEmptyMemorySections();
	for (const item of items) {
		if (!item || typeof item !== 'object') continue;
		const f = item as { text?: unknown; category?: unknown };
		if (typeof f.text !== 'string' || !f.text) continue;
		const category =
			typeof f.category === 'string' && MEMORY_CATEGORIES.includes(f.category as MemoryCategory) ? (f.category as MemoryCategory) : 'facts';
		sections[category].push(f.text.trim());
	}
	return renderMemoryMarkdown(sections);
}

function normalizeStored(stored: unknown): string | null {
	if (typeof stored === 'string') {
		if (stored.includes('## Facts') || stored.includes('# MEMORY.md')) return stored;
		try {
			const parsed: unknown = JSON.parse(stored);
			if (Array.isArray(parsed)) return legacyToMarkdown(parsed);
		} catch {}
		return stored;
	}
	if (Array.isArray(stored)) return legacyToMarkdown(stored);
	return null;
}

export async function tidyUser(
	db: PrismaClient,
	provider: Pick<TranslationProvider, 'chatCompletion'>,
	userId: string
): Promise<'ok' | 'rejected' | 'failed'> {
	const store = asStoreDb(db);
	try {
		const row = await userMemoryStore.read(store, userId);
		if (!row) return 'ok';
		const owner = await db.user.findUnique({ where: { id: userId }, select: { aiMemoryOptOut: true } });
		// Add a small offset so tidiedAt is never 1ms behind Prisma's @updatedAt on the same write.
		const tidyStamp = () => new Date(Date.now() + 100);
		if (owner?.aiMemoryOptOut) {
			// Marking it keeps opted-out rows from filling every nightly batch.
			await userMemoryStore.update(store, userId, { tidiedAt: tidyStamp() });
			return 'ok';
		}
		if (row.unreadable) {
			logger.error(`memory cannot be decrypted, leaving it untouched: ${userId}`);
			return 'failed';
		}
		const original = normalizeStored(row.longTerm);
		if (!original || !hasMemoryEntries(parseMemoryMarkdown(original))) {
			await userMemoryStore.update(store, userId, { tidiedAt: tidyStamp() });
			return 'ok';
		}

		const output = stripCodeFences(await provider.chatCompletion(MEMORY_TIDY_PROMPT, original, 'tidy provider'));

		if (tidyOutputValid(original, output)) {
			const sections = parseMemoryMarkdown(output);
			capMemorySections(sections);
			const saved = await userMemoryStore.updateIfUnchanged(store, userId, row.updatedAt, {
				longTerm: renderMemoryMarkdown(sections),
				tidiedAt: tidyStamp()
			});
			if (saved) return 'ok';
			logger.info(`memory changed while tidying, dropping the result: ${userId}`);
			return 'rejected';
		}
		logger.warn(`tidy output rejected, keeping original: ${userId}`);
		await userMemoryStore.update(store, userId, { tidiedAt: tidyStamp() });
		return 'rejected';
	} catch (error) {
		logger.error(`memory tidy failed: ${userId}`, String(error));
		// Still mark tidied on failure so broken entries don't retry every night.
		await userMemoryStore.update(store, userId, { tidiedAt: new Date(Date.now() + 100) }).catch(() => undefined);
		return 'failed';
	}
}

const CANDIDATE_SCAN_FACTOR = 10;

export async function findCandidates(db: PrismaClient, limit: number): Promise<string[]> {
	const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
	const scanCap = limit * CANDIDATE_SCAN_FACTOR;
	// 바뀌지 않은 기억이 스캔 창을 채워 바뀐 기억이 차례가 오지 않는 일이 없게, 정리 뒤 바뀐 행만 뽑아요.
	// Prisma의 where로는 시각 컬럼끼리 비교할 수 없어서 ID만 원시 쿼리로 읽고, 내용은 Store로 읽어요.
	const eligible = await db.$queryRaw<{ userId: string }[]>`
		SELECT "userId" FROM "UserMemory"
		WHERE "longTerm" IS NOT NULL
			AND ("tidiedAt" IS NULL OR ("tidiedAt" < ${cutoff} AND "updatedAt" > "tidiedAt"))
		ORDER BY "tidiedAt" ASC NULLS FIRST, "userId" ASC
		LIMIT ${scanCap}
	`;
	const candidates: string[] = [];
	for (let start = 0; start < eligible.length && candidates.length < limit; start += limit * 3) {
		const userIds = eligible.slice(start, start + limit * 3).map((row) => row.userId);
		const rows = await userMemoryStore.readMany(asStoreDb(db), userIds);
		const content = new Map(rows.map((row) => [row.userId, row]));
		for (const userId of userIds) {
			const row = content.get(userId);
			if (!row || row.unreadable) continue;
			const normalized = normalizeStored(row.longTerm);
			if (normalized && countMarkdownEntries(normalized) > 0) candidates.push(userId);
			if (candidates.length >= limit) break;
		}
	}
	return candidates;
}

export async function runMemoryTidy(
	db: PrismaClient,
	provider: Pick<TranslationProvider, 'chatCompletion'>,
	batchSize: number
): Promise<MemoryTidyStats> {
	if (stats.running) return memoryTidyStatus();
	// Replicas share Redis and would otherwise tidy (and pay for) the same rows twice.
	const lockAcquired = await sharedCache.acquireLock('sirubot:memory-tidy:lock', 30 * 60, { failClosedWhenConfigured: true });
	if (!lockAcquired) {
		logger.debug('memory tidy is already running on another replica, skipping this pass');
		return memoryTidyStatus();
	}
	stats.running = true;
	stats.lastRunAt = Date.now();
	stats.lastRunUsers = 0;
	stats.lastRunOk = 0;
	stats.lastRunRejected = 0;
	stats.lastRunFailed = 0;
	try {
		const candidates = await findCandidates(db, batchSize);
		stats.lastRunUsers = candidates.length;
		if (candidates.length > 0) logger.info(`memory tidy pass started (${candidates.length} users)`);
		for (const userId of candidates) {
			const result = await tidyUser(db, provider, userId);
			if (result === 'ok') stats.lastRunOk++;
			else if (result === 'rejected') stats.lastRunRejected++;
			else stats.lastRunFailed++;
			await sleep(TIDY_USER_DELAY_MS);
		}
		if (candidates.length > 0) logger.info('memory tidy pass finished');
	} catch (error) {
		logger.error('memory tidy batch failed:', String(error));
	} finally {
		stats.running = false;
		await sharedCache.releaseLock('sirubot:memory-tidy:lock').catch(() => undefined);
	}
	return memoryTidyStatus();
}

export function startMemoryTidyScheduler(
	db: PrismaClient | null,
	provider: TranslationProvider,
	options: { enabled: boolean; at: string; batchSize: number }
): () => void {
	if (!db || !provider.available || !options.enabled) {
		logger.warn(`memory tidy disabled (db: ${Boolean(db)}, provider: ${provider.available}, enabled: ${options.enabled})`);
		return () => {};
	}

	return scheduleDailyKst({
		at: options.at,
		fallback: { hour: 0, minute: 0 },
		onScheduled: (nextRunAt) => {
			stats.nextRunAt = nextRunAt;
		},
		run: () => runMemoryTidy(db, provider, options.batchSize)
	});
}
