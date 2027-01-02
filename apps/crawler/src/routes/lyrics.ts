import type { CrawlerLyrics, CrawlerLyricsResponse } from '@sirubot/utils/crawlerContract';
import { lyricsQuerySchema } from '@sirubot/utils/dataApiContract';
import type { FastifyInstance } from 'fastify';
import { fetchLyrics } from '../providers/lyrics.ts';
import { enabledLyricsProviders, fetchLyricsForTrack } from '../providers/lyricsSearch.ts';
import { LyricsNotFoundError } from '../providers/lyricsShared.ts';
import { CrawlError } from '../utils/errors.ts';
import { getLogger } from '../utils/logger.ts';
import { sendError } from '../utils/sendError.ts';

const logger = getLogger('lyrics');

async function lookup(search: () => Promise<CrawlerLyrics>): Promise<CrawlerLyricsResponse> {
	try {
		const result = await search();
		return { result, complete: result.complete !== false };
	} catch (error) {
		if (error instanceof LyricsNotFoundError) return { result: null, complete: error.complete };
		logger.warn(`lookup failed: ${String(error)}`);
		throw new CrawlError(502, 'upstream_failed', '외부 서비스 응답 실패. 잠시 후 다시 시도해 주세요.');
	}
}

/** 결과는 저장하지 않아요. 저장과 번역은 data-api가 해요. */
export function registerLyricsRoutes(fastify: FastifyInstance): void {
	fastify.get('/v1/lyrics', async (request, reply) => {
		try {
			const { q, title, artist, durationMs, source, videoId } = lyricsQuerySchema.parse(request.query);
			const search = title
				? () => fetchLyricsForTrack({ title, artist, durationMs, sourceName: source ?? null, videoId: videoId ?? null })
				: () => fetchLyrics(q!);
			return reply.send(await lookup(search));
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/lyrics/providers', async () => ({ enabled: enabledLyricsProviders() }));
}
