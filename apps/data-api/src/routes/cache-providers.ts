import type { FastifyInstance } from 'fastify';
import {
	chaptersQuerySchema,
	deliveryCarriersQuerySchema,
	deliveryTrackQuerySchema,
	lyricsQuerySchema,
	sponsorBlockQuerySchema,
	weatherQuerySchema,
	youtubeSuggestionsQuerySchema
} from '@sirubot/utils/dataApiContract';
import { normalizeTrackingNumber } from '@sirubot/utils/delivery';
import type { WeatherScope } from '@sirubot/utils/weather';
import { DataApiError, serveCached } from './serveCached.ts';
import { sendDomainError, sendError } from './common.ts';
import { fetchLyrics, fetchLyricsForTrack, LyricsNotFoundError, lyricsCacheKey, lyricsTrackCacheKey } from '../providers/lyrics.ts';
import { fetchWeather, weatherCacheKey } from '../providers/weather.ts';
import { deliveryTrackCacheKey, searchDeliveryCarriers, trackDelivery } from '../providers/delivery.ts';
import { chaptersCacheKey, fetchYouTubeChaptersFresh } from '../providers/chapters.ts';
import { fetchSponsorBlockSegmentsFresh, sponsorBlockCacheKey, sponsorBlockSegmentsSchema } from '../providers/sponsorblock.ts';
import { sharedCache } from '../utils/cache.ts';
import { getDb } from '../services/db.ts';
import { LyricsTranslator } from '../services/lyricsTranslation.ts';
import type { RouteDeps } from './index.ts';
import { fetchYouTubeSuggestionsFresh, youtubeSuggestionsCacheKey } from '../providers/youtubeSuggestions.ts';

const LYRICS_TTL_SECONDS = 30 * 24 * 3600;
const LYRICS_RETRY_TTL_SECONDS = 15 * 60;
const WEATHER_TTL_SECONDS = 15 * 60;

export function registerCacheProviderRoutes(fastify: FastifyInstance, deps: Pick<RouteDeps, 'translationProvider'>): void {
	const lyricsTranslator = new LyricsTranslator(getDb, deps.translationProvider);
	fastify.get('/v1/lyrics', async (request, reply) => {
		try {
			const { q, title, artist, durationMs, source, videoId } = lyricsQuerySchema.parse(request.query);
			const track = title ? { title, artist, durationMs, sourceName: source ?? null, videoId: videoId ?? null } : null;
			const { data, cached } = await serveCached({
				route: 'lyrics',
				key: track ? lyricsTrackCacheKey(track) : lyricsCacheKey(q!),
				ttlSeconds: (d) => (d.captionStatus === 'error' ? LYRICS_RETRY_TTL_SECONDS : LYRICS_TTL_SECONDS),
				negativeTtlSeconds: LYRICS_RETRY_TTL_SECONDS,
				provider: 'lrclib',
				fetchFresh: async () => {
					try {
						return await (track ? fetchLyricsForTrack(track) : fetchLyrics(q!));
					} catch (error) {
						if (error instanceof LyricsNotFoundError) throw new DataApiError(404, 'lyrics_not_found', '가사를 찾을 수 없어요.');
						throw error;
					}
				},
				validate: (d) => Boolean(d.plainLyrics || d.syncedLyrics)
			});
			const translation = await lyricsTranslator.lookup(data);
			const { captionTranslation: _hint, captionStatus: _status, ...body } = data;
			return reply.send({ ...body, translation, _cached: cached });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/weather', async (request, reply) => {
		try {
			const { location, scope } = weatherQuerySchema.parse(request.query);
			const { data, cached } = await serveCached({
				route: 'weather',
				key: weatherCacheKey(location, scope as WeatherScope),
				ttlSeconds: WEATHER_TTL_SECONDS,
				provider: 'open-meteo',
				fetchFresh: () => fetchWeather(location, scope as WeatherScope)
			});
			return reply.send({ ...data, _cached: cached });
		} catch (error) {
			if (error instanceof Error && error.name === 'WeatherError') return sendDomainError(reply, error, 'weather_error');
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/delivery/track', async (request, reply) => {
		try {
			const { carrier, number } = deliveryTrackQuerySchema.parse(request.query);
			const trackingNumber = normalizeTrackingNumber(number);
			const { data, cached } = await serveCached({
				route: 'delivery-track',
				key: deliveryTrackCacheKey(carrier.trim().toLowerCase(), trackingNumber),
				ttlSeconds: 5 * 60,
				provider: 'tracker-delivery',
				fetchFresh: () => trackDelivery(carrier, trackingNumber)
			});
			return reply.send({ ...data, _cached: cached });
		} catch (error) {
			if (error instanceof Error && error.name === 'DeliveryError') return sendDomainError(reply, error, 'delivery_error');
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/delivery/carriers', async (request, reply) => {
		try {
			const { q } = deliveryCarriersQuerySchema.parse(request.query);
			return reply.send({ carriers: await searchDeliveryCarriers(q) });
		} catch (error) {
			if (error instanceof Error && error.name === 'DeliveryError') return sendDomainError(reply, error, 'delivery_error');
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/chapters', async (request, reply) => {
		try {
			const { videoId, durationMs } = chaptersQuerySchema.parse(request.query);
			const { data, cached } = await serveCached({
				route: 'chapters',
				key: chaptersCacheKey(videoId, durationMs),
				ttlSeconds: (chapters) => (chapters.length > 0 ? 12 * 3600 : 3600),
				provider: 'youtube',
				fetchFresh: () => fetchYouTubeChaptersFresh(videoId, durationMs),
				validate: (d) => Array.isArray(d)
			});
			return reply.send({ chapters: data, _cached: cached });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/youtube/suggestions', async (request, reply) => {
		try {
			const { q } = youtubeSuggestionsQuerySchema.parse(request.query);
			const { data, cached } = await serveCached({
				route: 'youtube-suggestions',
				key: youtubeSuggestionsCacheKey(q),
				ttlSeconds: 10 * 60,
				provider: 'youtube',
				fetchFresh: () => fetchYouTubeSuggestionsFresh(q),
				validate: (suggestions) => Array.isArray(suggestions)
			});
			return reply.send({ suggestions: data, _cached: cached });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/sponsorblock/segments', async (request, reply) => {
		try {
			const { videoId } = sponsorBlockQuerySchema.parse(request.query);
			const key = sponsorBlockCacheKey(videoId);
			const staleKey = `${key}:stale`;
			try {
				const { data, cached } = await serveCached({
					route: 'sponsorblock',
					key,
					ttlSeconds: (segments) => (segments.length > 0 ? 24 * 3600 : 3600),
					provider: 'sponsorblock',
					fetchFresh: () => fetchSponsorBlockSegmentsFresh(videoId),
					validate: (segments) => sponsorBlockSegmentsSchema.safeParse(segments).success
				});
				if (!cached) await sharedCache.set(staleKey, JSON.stringify(data), 7 * 24 * 3600);
				return reply.send({ segments: data, _cached: cached, stale: false });
			} catch (error) {
				const stale = await sharedCache.get(staleKey);
				if (stale) {
					try {
						const segments = sponsorBlockSegmentsSchema.parse(JSON.parse(stale));
						if (segments.length > 0) return reply.send({ segments, _cached: true, stale: true });
					} catch {}
				}
				throw error;
			}
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
