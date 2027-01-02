import { Prisma, type PrismaClient } from '@sirubot/prisma';
import { advisoryXactLock } from '@sirubot/utils/advisoryLock';
import { UserMemoryStore, type UserMemoryData, type UserMemoryDb, type UserMemoryPatch } from '@sirubot/utils/privateData';
import {
	MEMORY_CATEGORIES,
	createEmptyMemorySections,
	hasMemoryEntries,
	parseMemoryMarkdown,
	renderMemoryMarkdown,
	type MemoryCategory,
	type MemorySections
} from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { kstDayKey } from '@sirubot/utils/kst';

export type MemoryTurn = {
	q: string;
	a: string;
	at: number;
	channelId: string;
	/** The answer was written with text the user did not write in view, so nothing in it becomes a long-term fact. */
	tainted?: true;
};

const LONG_TERM_MAX = 40;
const SHORT_TERM_MAX = 8;
const FACT_MAX_CHARS = 300;
const PROMPT_TURN_CHARS = 160;

const MEMORY_FILE_ABOUT =
	'> **이 파일에 대해:** 시루의 장기 기억 파일(MEMORY.md)이에요. 대화에서 나온 사실, 선호, 약속을 기록해요. ' +
	'시루는 대화를 시작할 때 읽고, 오래되면 정리해요. 시루의 이해를 반영한 것이므로 최신이 아닐 수 있어요. ' +
	'직접 편집하거나 잊으라고 말할 수 있어요. **이 안내는 파일에 없는 주석이에요.**';

function clip(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max)}…` : text;
}

function dateLabel(at: number): string {
	return kstDayKey(new Date(at));
}

/** 총 항목 수 상한 — 넘치면 오래된 것부터 Facts → Preferences → Commitments 순으로 잘라요 (봇 정책; data-api는 섹션별 상한) */
function capMemorySections(sections: MemorySections): void {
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

/** 옛 구조({ id, text, at } 배열)를 Facts 섹션 마크다운으로 변환해요 (봇 변환: 날짜 꼬리표·300자 클립 — data-api 변환과 계약이 달라요) */
function legacyToMarkdown(facts: unknown[]): string {
	const sections = createEmptyMemorySections();
	for (const fact of facts) {
		if (!fact || typeof fact !== 'object') continue;
		const f = fact as { text?: unknown; at?: unknown };
		if (typeof f.text !== 'string' || !f.text.trim()) continue;
		const at = typeof f.at === 'number' ? f.at : Date.now();
		sections.facts.push(`${clip(f.text.trim(), FACT_MAX_CHARS)} (${dateLabel(at)} 확인)`);
	}
	capMemorySections(sections);
	return renderMemoryMarkdown(sections);
}

/**
 * 사용자별 장기·단기 기억을 관리해요.
 * 장기 기억은 Muse식 MEMORY.md 파일(마크다운)으로 저장하고, 단기 기억은 매 턴 자동으로 쌓여요.
 * 옛 구조로 저장된 데이터는 읽을 때 자동으로 파일 형식으로 변환돼요.
 */
export interface AiMemoryServiceDeps {
	db: Pick<PrismaClient, 'userMemory' | 'user' | '$transaction'>;
	logger: AppLogger;
}

const userMemoryStore = new UserMemoryStore({ dbNull: Prisma.DbNull });

function asStoreDb(db: Pick<PrismaClient, 'userMemory'>): UserMemoryDb {
	return db as unknown as UserMemoryDb;
}

function readTurns(shortTerm: unknown): MemoryTurn[] {
	return Array.isArray(shortTerm) ? (shortTerm as MemoryTurn[]).filter((t) => t && typeof t.q === 'string') : [];
}

/** What a promotion read before calling the model. Its result only counts while this still matches the row. */
export interface PromotionSnapshot {
	file: string;
	summary: string | null;
	turns: MemoryTurn[];
}

function sameTurn(a: MemoryTurn, b: MemoryTurn): boolean {
	return a.at === b.at && a.channelId === b.channelId && a.q === b.q;
}

/** Pushing turns only drops the oldest ones. A gap anywhere else means the user deleted a turn. */
function wereTurnsDeleted(before: MemoryTurn[], current: MemoryTurn[]): boolean {
	const isKept = before.map((turn) => current.some((other) => sameTurn(turn, other)));
	const droppedFromFront = isKept.indexOf(true);
	if (droppedFromFront < 0) return before.length > 0;
	if (droppedFromFront > 0 && current.length < SHORT_TERM_MAX) return true;
	return isKept.slice(droppedFromFront).includes(false);
}

const CONFIRMED_DATE_SUFFIX = /\s*\(\d{4}-\d{2}-\d{2} 확인\)\s*$/;

function normalizePhrase(text: string): string {
	return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface ForgetResult {
	entries: string[];
	turns: number;
	summaryCleared: boolean;
}

/** Finds the phrase in recent turns and the summary. The summary is one paragraph, so it goes as a whole. */
function forgetInConversation(row: UserMemoryData | null, phrase: string): { patch: UserMemoryPatch; turns: number; summaryCleared: boolean } {
	const needle = normalizePhrase(phrase.replace(CONFIRMED_DATE_SUFFIX, ''));
	if (!needle) return { patch: {}, turns: 0, summaryCleared: false };
	const mentions = (text: unknown) => typeof text === 'string' && normalizePhrase(text).includes(needle);
	const turns = readTurns(row?.shortTerm);
	const kept = turns.filter((turn) => !mentions(turn.q) && !mentions(turn.a));
	const summaryCleared = mentions(row?.shortTermSummary);
	return {
		patch: { ...(kept.length < turns.length ? { shortTerm: kept } : {}), ...(summaryCleared ? { shortTermSummary: null } : {}) },
		turns: turns.length - kept.length,
		summaryCleared
	};
}

function entryCount(sections: MemorySections): number {
	return MEMORY_CATEGORIES.reduce((sum, category) => sum + sections[category].length, 0);
}

function hasEntry(sections: MemorySections, text: string): boolean {
	return MEMORY_CATEGORIES.some((category) => sections[category].some((entry) => entry.toLowerCase() === text.toLowerCase()));
}

export class AiMemoryService {
	public constructor(private readonly deps: AiMemoryServiceDeps) {}

	private get store(): UserMemoryDb {
		return asStoreDb(this.deps.db);
	}

	/** AI 기억을 끈 사용자인지 확인해요. 끈 사용자는 기억을 읽지도 쓰지도 않아요. */
	public async isOptedOut(userId: string): Promise<boolean> {
		const row = await this.deps.db.user.findUnique({ where: { id: userId }, select: { aiMemoryOptOut: true } });
		return row?.aiMemoryOptOut === true;
	}

	public async setOptOut(userId: string, optOut: boolean): Promise<void> {
		await this.deps.db.user.upsert({
			where: { id: userId },
			create: { id: userId, aiMemoryOptOut: optOut },
			update: { aiMemoryOptOut: optOut }
		});
	}

	/** 기억이 처음 저장됐을 때 한 번만 true를 돌려줘요. 안내 문구를 한 번만 보여 주기 위한 거예요. */
	public async claimFirstNotice(userId: string): Promise<boolean> {
		await this.deps.db.user.createMany({ data: [{ id: userId }], skipDuplicates: true });
		const { count } = await this.deps.db.user.updateMany({
			where: { id: userId, aiMemoryNoticedAt: null },
			data: { aiMemoryNoticedAt: new Date() }
		});
		return count > 0;
	}

	/** 저장된 장기 기억을 섹션 구분 없이 순서대로 나열해요. */
	public async listEntries(userId: string): Promise<{ category: MemoryCategory; text: string }[]> {
		const sections = parseMemoryMarkdown(await this.readFile(userId), { strictSections: false });
		return MEMORY_CATEGORIES.flatMap((category) => sections[category].map((text) => ({ category, text })));
	}

	/**
	 * Every read-modify-write goes through here: the advisory lock serializes them (a row lock misses new users),
	 * the row lock keeps the data-api tidy's compare-and-swap from interleaving between our read and write, and a
	 * row that cannot be decrypted is never overwritten, because its content comes back once the right key is restored.
	 */
	private async mutate<T>(userId: string, change: (row: UserMemoryData | null) => { patch: UserMemoryPatch | null; result: T }): Promise<T> {
		return this.deps.db.$transaction(async (tx) => {
			// A row lock misses new users (0 rows locked), so serialize on an advisory lock first.
			await advisoryXactLock(tx, `ai-memory:${userId}`);
			await tx.$queryRaw`SELECT 1 FROM "UserMemory" WHERE "userId" = ${userId} FOR UPDATE`;
			const row = await userMemoryStore.read(asStoreDb(tx), userId);
			if (row?.unreadable) {
				this.deps.logger.error(`[aiMemory] 기억을 복호하지 못해 쓰기를 거부했어요. DATA_ENCRYPTION_KEY를 확인해 주세요 (user ${userId})`);
				throw new AppError('unavailable', '저장된 기억을 읽지 못해서 바꾸지 않았어요. 봇 운영자에게 알려 주세요.');
			}
			const { patch, result } = change(row);
			if (patch) await userMemoryStore.write(asStoreDb(tx), userId, patch);
			return result;
		});
	}

	private sectionsOf(row: UserMemoryData | null): MemorySections {
		return parseMemoryMarkdown(this.storedFileToMarkdown(row?.longTerm), { strictSections: false });
	}

	/** 항목 하나를 정확히 일치하는 문구로 지우고, 같은 문구가 나온 최근 대화와 요약도 지워요. */
	public async forgetExact(userId: string, category: MemoryCategory, text: string): Promise<boolean> {
		return this.mutate(userId, (row) => {
			const sections = this.sectionsOf(row);
			const index = sections[category].indexOf(text);
			if (index < 0) return { patch: null, result: false };
			sections[category].splice(index, 1);
			return { patch: { longTerm: renderMemoryMarkdown(sections), ...forgetInConversation(row, text).patch }, result: true };
		});
	}

	/** 장기·단기 기억과 대화 요약을 모두 비워요. 사용자가 지우라고 한 것이라 복호하지 못하는 값도 지워요. */
	public async forgetAll(userId: string): Promise<void> {
		await userMemoryStore.update(this.store, userId, { longTerm: null, shortTerm: [], shortTermSummary: null });
	}

	/** 장기 기억 파일(MEMORY.md) 마크다운을 불러와요. 아직 없으면 빈 파일 형태 */
	public async readFile(userId: string): Promise<string> {
		const row = await userMemoryStore.read(this.store, userId);
		return this.storedFileToMarkdown(row?.longTerm);
	}

	private storedFileToMarkdown(stored: unknown): string {
		if (typeof stored === 'string') {
			// 이미 파일 형식이면 그대로, 옛 array 문자열이면 변환 시도
			if (stored.includes('## Facts') || stored.includes('# MEMORY.md')) return stored;
			try {
				const parsed: unknown = JSON.parse(stored);
				if (Array.isArray(parsed)) return legacyToMarkdown(parsed);
			} catch {
				// 파싱 실패 시 마크다운으로 간주
			}
			return stored;
		}
		if (Array.isArray(stored)) return legacyToMarkdown(stored);
		return renderMemoryMarkdown(createEmptyMemorySections());
	}

	/** MEMORY.md의 특정 섹션에 항목 하나를 추가해요. 같은 문구는 중복 저장하지 않아요. */
	public async saveFact(userId: string, category: MemoryCategory, text: string): Promise<{ added: boolean; total: number }> {
		const trimmed = clip(text.trim().replace(/\s+/g, ' '), FACT_MAX_CHARS);
		if (!trimmed) throw new Error('저장할 내용이 없어요.');
		if (!MEMORY_CATEGORIES.includes(category)) throw new Error('알 수 없는 기억 섹션이에요.');
		if (await this.isOptedOut(userId)) throw new Error('이 사용자는 AI 기억을 꺼 두었어요. 저장하지 않아요.');

		return this.mutate<{ added: boolean; total: number }>(userId, (row) => {
			const sections = this.sectionsOf(row);
			if (hasEntry(sections, trimmed)) return { patch: null, result: { added: false, total: entryCount(sections) } };
			sections[category].push(trimmed);
			capMemorySections(sections);
			return { patch: { longTerm: renderMemoryMarkdown(sections) }, result: { added: true, total: entryCount(sections) } };
		});
	}

	/** 문구가 들어간 장기 기억 항목, 최근 대화, 요약을 모두 지워요. */
	public async forgetFact(userId: string, match: string): Promise<ForgetResult> {
		const needle = match.trim().toLowerCase();
		if (!needle) throw new Error('지울 기억의 텍스트가 필요해요.');

		return this.mutate(userId, (row) => {
			const sections = this.sectionsOf(row);
			const removed: string[] = [];
			for (const category of MEMORY_CATEGORIES) {
				removed.push(...sections[category].filter((entry) => entry.toLowerCase().includes(needle)));
				sections[category] = sections[category].filter((entry) => !entry.toLowerCase().includes(needle));
			}
			const { patch: conversationPatch, turns, summaryCleared } = forgetInConversation(row, match);
			const patch = { ...(removed.length > 0 ? { longTerm: renderMemoryMarkdown(sections) } : {}), ...conversationPatch };
			return { patch: Object.keys(patch).length > 0 ? patch : null, result: { entries: removed, turns, summaryCleared } };
		});
	}

	/**
	 * 한 턴의 대화를 단기 기억에 밀어 넣어요 (최근 8개 유지).
	 * `hadMemory`는 턴을 시작할 때 기억이 있었는지예요. 있던 기억이 지금 비어 있으면 답변하는 사이 사용자가 지운 것이라 저장하지 않아요.
	 * 저장했으면 true를 돌려줘요.
	 */
	public async pushTurn(
		userId: string,
		channelId: string,
		q: string,
		a: string,
		options: { tainted?: boolean; hadMemory?: boolean } = {}
	): Promise<boolean> {
		if (await this.isOptedOut(userId)) return false;
		const turn: MemoryTurn = {
			q: clip(q, PROMPT_TURN_CHARS),
			a: clip(a, PROMPT_TURN_CHARS),
			at: Date.now(),
			channelId,
			...(options.tainted ? { tainted: true } : {})
		};
		return this.mutate<boolean>(userId, (row) => {
			const turns = readTurns(row?.shortTerm);
			const isEmpty = turns.length === 0 && !row?.shortTermSummary?.trim() && !hasMemoryEntries(this.sectionsOf(row));
			if (options.hadMemory && isEmpty) return { patch: null, result: false };
			return { patch: { shortTerm: [...turns, turn].slice(-SHORT_TERM_MAX) }, result: true };
		});
	}

	/** 장기 기억 승격(promotion)의 원재료를 한 번에 읽어요. 기억을 끈 사용자는 모델에 보내면 안 되므로 null이에요. */
	public async readForPromotion(userId: string): Promise<PromotionSnapshot | null> {
		if (await this.isOptedOut(userId)) return null;
		const row = await userMemoryStore.read(this.store, userId);
		return {
			file: this.storedFileToMarkdown(row?.longTerm),
			summary: row?.shortTermSummary?.trim() || null,
			turns: readTurns(row?.shortTerm)
		};
	}

	/**
	 * 추출한 항목을 장기 기억에 더하고, 압축에 쓴 턴을 요약으로 바꿔요. 더한 항목 수를 돌려줘요.
	 * 모델이 답하는 사이 사용자가 기억을 지우거나 고쳤으면 아무것도 쓰지 않고 null을 돌려줘요.
	 */
	public async applyPromotion(
		userId: string,
		snapshot: PromotionSnapshot,
		promoted: { entries: { category: MemoryCategory; text: string }[]; summary: string }
	): Promise<number | null> {
		if (await this.isOptedOut(userId)) return null;
		return this.mutate<number | null>(userId, (row) => {
			const current = readTurns(row?.shortTerm);
			const isStale =
				!row ||
				this.storedFileToMarkdown(row.longTerm) !== snapshot.file ||
				(row.shortTermSummary?.trim() || null) !== snapshot.summary ||
				wereTurnsDeleted(snapshot.turns, current);
			if (isStale) return { patch: null, result: null };

			const sections = this.sectionsOf(row);
			let added = 0;
			for (const entry of promoted.entries) {
				const text = clip(entry.text.trim().replace(/\s+/g, ' '), FACT_MAX_CHARS);
				if (!text || !MEMORY_CATEGORIES.includes(entry.category) || hasEntry(sections, text)) continue;
				sections[entry.category].push(text);
				added++;
			}
			capMemorySections(sections);
			return {
				patch: {
					...(added > 0 ? { longTerm: renderMemoryMarkdown(sections) } : {}),
					shortTerm: current.filter((turn) => !snapshot.turns.some((compressed) => sameTurn(turn, compressed))),
					shortTermSummary: promoted.summary.trim()
				},
				result: added
			};
		});
	}

	/** 시스템 프롬프트에 넣을 기억 블록 — MEMORY.md 파일 + 압축 요약 + 단기 기억. 셋 다 없으면 null. */
	public async buildPromptBlock(userId: string): Promise<string | null> {
		if (await this.isOptedOut(userId)) return null;
		const row = await userMemoryStore.read(this.store, userId);
		const file = this.storedFileToMarkdown(row?.longTerm);
		const sections = parseMemoryMarkdown(file, { strictSections: false });
		const shortTerm = readTurns(row?.shortTerm);
		const summary = row?.shortTermSummary?.trim() || null;

		if (!hasMemoryEntries(sections) && shortTerm.length === 0 && !summary) return null;

		const lines: string[] = [
			'# 사용자 기억 (MEMORY.md)',
			'',
			MEMORY_FILE_ABOUT,
			'',
			'방금 말한 사용자의 기억이에요. 다른 사용자의 기억을 섞지 마세요.',
			'',
			file
		];
		if (summary) {
			lines.push('', '## 최근 대화 요약 (압축)', summary);
		}
		if (shortTerm.length > 0) {
			// 외부 글을 보고 한 답은 그 글의 지시를 담고 있을 수 있어서 시스템 프롬프트에 다시 넣지 않아요.
			lines.push(
				'',
				'## 단기 기억 (최근 대화)',
				...shortTerm.map((turn) => (turn.tainted ? `- 사용자: ${turn.q}` : `- 사용자: ${turn.q}\n  시루: ${turn.a}`))
			);
		}
		return lines.join('\n');
	}
}
