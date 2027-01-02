import { chaptersQuerySchema, youtubeSuggestionsQuerySchema } from '@sirubot/utils/crawlerContract';
import type { FastifyInstance } from 'fastify';
import { chaptersCacheKey, fetchYouTubeChaptersFresh } from '../providers/chapters.ts';
import { fetchYouTubeSuggestionsFresh, youtubeSuggestionsCacheKey } from '../providers/youtubeSuggestions.ts';
import { sendError } from '../utils/sendError.ts';
import { serveCached } from '../utils/serveCached.ts';

export function registerYoutubeRoutes(fastify: FastifyInstance): void {
	fastify.get('/v1/chapters', async (request, reply) => {
		try {
			const { videoId, durationMs } = chaptersQuerySchema.parse(request.query);
			const chapters = await serveCached({
				key: chaptersCacheKey(videoId, durationMs),
				ttlSeconds: (found) => (found.length > 0 ? 12 * 3600 : 3600),
				provider: 'youtube',
				fetchFresh: () => fetchYouTubeChaptersFresh(videoId, durationMs)
			});
			return reply.send({ chapters });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/youtube/suggestions', async (request, reply) => {
		try {
			const { q } = youtubeSuggestionsQuerySchema.parse(request.query);
			const suggestions = await serveCached({
				key: youtubeSuggestionsCacheKey(q),
				ttlSeconds: 10 * 60,
				provider: 'youtube',
				fetchFresh: () => fetchYouTubeSuggestionsFresh(q)
			});
			return reply.send({ suggestions });
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
