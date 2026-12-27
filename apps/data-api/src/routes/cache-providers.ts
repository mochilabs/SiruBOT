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
import { fetchLyrics, lyricsCacheKey, lyricsTrackCacheKey } from '../providers/lyrics.ts';
import { fetchLyricsForTrack, isLyricsProviderEnabled } from '../providers/lyricsSearch.ts';
import { LyricsNotFoundError } from '../providers/lyricsShared.ts';
import type { LyricsResult } from '../providers/types.ts';
import { fetchWeather, weatherCacheKey } from '../providers/weather.ts';
import { deliveryTrackCacheKey, searchDeliveryCarriers, trackDelivery } from '../providers/delivery.ts';
import { chaptersCacheKey, fetchYouTubeChaptersFresh } from '../providers/chapters.ts';
import { fetchSponsorBlockSegmentsFresh, sponsorBlockCacheKey, sponsorBlockSegmentsSchema } from '../providers/sponsorblock.ts';
import { sharedCache } from '../utils/cache.ts';
import { getDb } from '../services/db.ts';
import { LyricsTranslator } from '../services/lyricsTranslation.ts';
import type { RouteDeps } from './index.ts';
import { fetchYouTubeSuggestionsFresh, youtubeSuggestionsCacheKey } from '../providers/youtubeSuggestions.ts';

/** 싱크까지 맞는 가사는 바뀔 일이 거의 없어요. 규칙이 바뀌면 키 버전을 올려서 버려요. */
const LYRICS_TTL_SECONDS = 365 * 24 * 3600;
const LYRICS_IMPERFECT_TTL_SECONDS = 24 * 3600;
const LYRICS_MISS_TTL_SECONDS = 6 * 3600;
const LYRICS_RETRY_TTL_SECONDS = 15 * 60;
const LYRICS_REFRESH_COOLDOWN_SECONDS = 10 * 60;
const WEATHER_TTL_SECONDS = 15 * 60;

function lyricsTtlSeconds(lyrics: LyricsResult): number {
	if (lyrics.syncedLyrics && lyrics.timing !== 'near') return LYRICS_TTL_SECONDS;
	return lyrics.complete === false ? LYRICS_RETRY_TTL_SECONDS : LYRICS_IMPERFECT_TTL_SECONDS;
}

async function claimLyricsRefresh(key: string): Promise<boolean> {
	const cooldownKey = `${key}:refreshed`;
	if (await sharedCache.get(cooldownKey)) return false;
	await sharedCache.set(cooldownKey, '1', LYRICS_REFRESH_COOLDOWN_SECONDS);
	return true;
}

export function registerCacheProviderRoutes(fastify: FastifyInstance, deps: Pick<RouteDeps, 'translationProvider'>): void {
	const lyricsTranslator = new LyricsTranslator(getDb, deps.translationProvider);
	fastify.get('/v1/lyrics', async (request, reply) => {
		try {
			const { q, title, artist, durationMs, source, videoId, refresh, translation: translationMode } = lyricsQuerySchema.parse(request.query);
			const track = title ? { title, artist, durationMs, sourceName: source ?? null, videoId: videoId ?? null } : null;
			const key = track ? lyricsTrackCacheKey(track) : lyricsCacheKey(q!);
			const { data, cached } = await serveCached({
				route: 'lyrics',
				key,
				ttlSeconds: lyricsTtlSeconds,
				negativeTtlSeconds: LYRICS_MISS_TTL_SECONDS,
				accept: (d) => !d.provider || isLyricsProviderEnabled(d.provider),
				refresh: refresh ? await claimLyricsRefresh(key) : false,
				fetchFresh: async () => {
					try {
						return await (track ? fetchLyricsForTrack(track) : fetchLyrics(q!));
					} catch (error) {
						if (error instanceof LyricsNotFoundError)
							throw new DataApiError(
								404,
								'lyrics_not_found',
								'가사를 찾을 수 없어요.',
								error.complete ? LYRICS_MISS_TTL_SECONDS : LYRICS_RETRY_TTL_SECONDS
							);
						throw error;
					}
				},
				validate: (d) => Boolean(d.plainLyrics || d.syncedLyrics)
			});
			const translation = await lyricsTranslator.lookup(data, { start: translationMode !== 'cached' });
			const { captionTranslation: _hint, complete: _complete, ...body } = data;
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
