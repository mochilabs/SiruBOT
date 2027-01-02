import type { PrismaClient } from '@sirubot/prisma';
import { MemoryCache } from '@sirubot/utils';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { advisoryXactLock } from '@sirubot/utils/advisoryLock';

export const TTS_PRONUNCIATION_MAX_ENTRIES = 50;
export const TTS_PRONUNCIATION_TERM_MAX = 20;
export const TTS_PRONUNCIATION_READING_MAX = 40;

export interface TtsPronunciationEntry {
	term: string;
	reading: string;
}

export type SetPronunciationResult = 'ok' | 'limit' | 'error';

/** 긴 단어부터 치환해 짧은 부분 문자열이 먼저 매칭되지 않게 해요. */
export function applyPronunciations(text: string, entries: readonly TtsPronunciationEntry[]): string {
	if (entries.length === 0) return text;
	const sorted = [...entries].sort((a, b) => b.term.length - a.term.length);
	const pattern = new RegExp(sorted.map((entry) => entry.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
	const readings = new Map(sorted.map((entry) => [entry.term.toLowerCase(), entry.reading]));
	return text.replace(pattern, (match) => readings.get(match.toLowerCase()) ?? match);
}

export interface TtsPronunciationDeps {
	db: Pick<PrismaClient, 'ttsPronunciation' | '$transaction'>;
	logger: AppLogger;
}

export class TtsPronunciationService {
	private readonly cache = new MemoryCache<string, TtsPronunciationEntry[]>({ ttl: 60_000, maxSize: 500 });

	public constructor(private readonly deps: TtsPronunciationDeps) {}

	public async list(guildId: string): Promise<TtsPronunciationEntry[]> {
		const cached = this.cache.get(guildId);
		if (cached) return cached;
		let entries: TtsPronunciationEntry[] = [];
		try {
			const rows = await this.deps.db.ttsPronunciation.findMany({ where: { guildId }, orderBy: { term: 'asc' } });
			entries = rows.map((row) => ({ term: row.term, reading: row.reading }));
		} catch (error) {
			this.deps.logger.error(`[ttsPronunciation] 조회 실패 guild=${guildId}: ${error instanceof Error ? error.message : String(error)}`);
			return [];
		}
		this.cache.set(guildId, entries);
		return entries;
	}

	public async apply(guildId: string, text: string): Promise<string> {
		return applyPronunciations(text, await this.list(guildId));
	}

	/** 추가·수정 — 새 단어일 때만 상한(50개)을 본다 */
	public async set(guildId: string, term: string, reading: string): Promise<SetPronunciationResult> {
		try {
			const saved = await this.deps.db.$transaction(async (tx) => {
				await advisoryXactLock(tx, `tts-pronunciation:${guildId}`);
				const existing = await tx.ttsPronunciation.findUnique({ where: { guildId_term: { guildId, term } } });
				if (!existing && (await tx.ttsPronunciation.count({ where: { guildId } })) >= TTS_PRONUNCIATION_MAX_ENTRIES) return false;
				await tx.ttsPronunciation.upsert({
					where: { guildId_term: { guildId, term } },
					create: { guildId, term, reading },
					update: { reading }
				});
				return true;
			});
			if (!saved) return 'limit';
			this.cache.delete(guildId);
			return 'ok';
		} catch (error) {
			this.deps.logger.error(`[ttsPronunciation] 저장 실패 guild=${guildId}: ${error instanceof Error ? error.message : String(error)}`);
			return 'error';
		}
	}

	/** 삭제 — 지워진 항목이 있으면 true */
	public async remove(guildId: string, term: string): Promise<boolean> {
		try {
			const result = await this.deps.db.ttsPronunciation.deleteMany({ where: { guildId, term } });
			this.cache.delete(guildId);
			return result.count > 0;
		} catch (error) {
			this.deps.logger.error(`[ttsPronunciation] 삭제 실패 guild=${guildId}: ${error instanceof Error ? error.message : String(error)}`);
			return false;
		}
	}
}
