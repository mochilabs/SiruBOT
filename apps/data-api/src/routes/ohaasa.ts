import type { FastifyInstance } from 'fastify';
import { getLogger } from '../utils/logger.ts';
import { sharedCache } from '../utils/cache.ts';
import { metrics } from '../utils/metrics.ts';
import { serveCached } from './serveCached.ts';
import { sendError } from './common.ts';
import { fetchOhaasaRaw } from '../providers/crawlerClient.ts';
import type { DailyHoroscope } from '../providers/types.ts';
import { translateDaily } from '../providers/translate.ts';
import type { OpenAICompatTranslationProvider } from '../providers/translate.ts';
import { lastGoodDaily } from '../services/ohaasaScheduler.ts';
import { getDb } from '../services/db.ts';
import { readOhaasaHistory, recordOhaasaRanks } from '../services/ohaasaHistory.ts';
import { ohaasaHistoryQuerySchema } from '@sirubot/utils/dataApiContract';
import { horoscopeDayKey } from '@sirubot/utils/kst';
import { ohaasaCacheKey } from '../services/ohaasaCache.ts';
import { DataApiError } from './serveCached.ts';

const logger = getLogger('ohaasaRoute');
const TTL_SECONDS = 7 * 24 * 3600;
const PAST_BROADCAST_TTL_SECONDS = 3600;

async function readTranslated(date: string): Promise<DailyHoroscope | null> {
	try {
		const cached = await sharedCache.get(ohaasaCacheKey(date));
		const daily = cached ? (JSON.parse(cached) as DailyHoroscope) : null;
		return daily?.translated ? daily : null;
	} catch {
		return null;
	}
}

export function registerOhaasaRoutes(fastify: FastifyInstance, deps: { translationProvider: OpenAICompatTranslationProvider }): void {
	fastify.get('/v1/ohaasa', async (_request, reply) => {
		try {
			const today = horoscopeDayKey();
			const { data, cached } = await serveCached({
				route: 'ohaasa',
				key: ohaasaCacheKey(today),
				// A past broadcast is only a stand-in, so look for today's again soon.
				ttlSeconds: (d) => (d.date < today ? PAST_BROADCAST_TTL_SECONDS : TTL_SECONDS),
				provider: 'ohaasa',
				fetchFresh: async () => {
					const raw = await fetchOhaasaRaw();
					if (raw.date !== today) {
						const translated = await readTranslated(raw.date);
						if (translated) return translated;
					}
					if (deps.translationProvider.available) {
						try {
							return await translateDaily(raw, deps.translationProvider);
						} catch (error) {
							logger.warn(`ohaasa translation failed, serving raw: ${error instanceof Error ? error.message : String(error)}`);
							return raw;
						}
					}
					return raw;
				},
				validate: (d) => Array.isArray(d.horoscopes) && d.horoscopes.length > 0
			}).catch(async (error) => {
				const stale = lastGoodDaily();
				if (stale) {
					metrics.hit('ohaasa');
					return { data: stale, cached: true as boolean };
				}
				throw error;
			});
			if (!cached) void recordOhaasaRanks(getDb(), data);
			return reply.send({ ...data, _cached: cached });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/ohaasa/history', async (request, reply) => {
		try {
			const { days } = ohaasaHistoryQuerySchema.parse(request.query);
			const db = getDb();
			if (!db) throw new DataApiError(503, 'database_unavailable', '기록을 불러올 수 없어요.');
			return reply.send(await readOhaasaHistory(db, days));
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
