import { msUntilKst } from '@sirubot/utils/kst';
import type { Env } from '../config/env.ts';
import { sharedCache } from '../utils/cache.ts';
import { getLogger } from '../utils/logger.ts';
import { parseClock } from '../utils/parseClock.ts';
import { fetchOhaasaRaw, getTodayDateString, ohaasaCacheKey } from '../providers/ohaasa.ts';
import { translateDaily, type TranslationProvider } from '../providers/translate.ts';
import type { DailyHoroscope } from '../providers/types.ts';
import { getDb } from './db.ts';
import { recordOhaasaRanks } from './ohaasaHistory.ts';

const logger = getLogger('ohaasa-scheduler');

const REDIS_TTL_SECONDS = 7 * 24 * 3600;
const LOCK_TTL_SECONDS = 90;
const JITTER_MAX_MS = 20 * 60_000;
const BACKFILL_DAYS = 7;

let lastGood: DailyHoroscope | null = null;
let lastRefreshAt: number | null = null;
let lastSource: string | null = null;

export function ohaasaStatus(): {
	date: string | null;
	refreshedAt: number | null;
	source: string | null;
} {
	return {
		date: lastGood?.date ?? null,
		refreshedAt: lastRefreshAt,
		source: lastSource
	};
}

export function lastGoodDaily(): DailyHoroscope | null {
	return lastGood;
}

export async function refreshOnce(provider: TranslationProvider | null): Promise<DailyHoroscope> {
	const raw = await fetchOhaasaRaw();
	const key = ohaasaCacheKey(raw.date);
	const commit = async (daily: DailyHoroscope, source: string): Promise<void> => {
		lastGood = daily;
		lastRefreshAt = Date.now();
		lastSource = source;
		await sharedCache.set(key, JSON.stringify(daily), REDIS_TTL_SECONDS);
		await recordOhaasaRanks(getDb(), daily);
	};

	if (!provider || !provider.available) {
		await commit(raw, 'raw');
		return raw;
	}

	const acquired = await sharedCache.acquireLock(`${key}:lock`, LOCK_TTL_SECONDS);
	if (!acquired) return raw;

	try {
		const daily = await translateDaily(raw, provider);
		await commit(daily, 'translated');
		logger.info(`ohaasa refreshed: ${daily.date} (translated)`);
		return daily;
	} catch (error) {
		logger.warn('ohaasa translation failed, serving raw:', String(error));
		await commit(raw, 'raw-fallback');
		return raw;
	}
}

function msUntilNextRefresh(refreshAt: string): number {
	const { hour, minute } = parseClock(refreshAt, { hour: 6, minute: 50 });
	return Math.max(60_000, msUntilKst(new Date(), hour, minute, JITTER_MAX_MS));
}

/** Store the days still in the Redis cache (TTL 7 days), so history starts before the first scheduled refresh. */
async function backfillFromCache(): Promise<void> {
	const db = getDb();
	if (!db) return;
	// Cache keys use the Japanese broadcast date, which can be a day ahead of UTC.
	for (let i = -1; i < BACKFILL_DAYS; i++) {
		const date = new Date(Date.now() - i * 86_400_000);
		const key = ohaasaCacheKey(date.toISOString().slice(0, 10).replace(/-/g, '/'));
		const cached = await sharedCache.get(key).catch(() => null);
		if (!cached) continue;
		try {
			await recordOhaasaRanks(db, JSON.parse(cached) as DailyHoroscope);
		} catch {}
	}
}

export function startOhaasaScheduler(env: Env, provider: TranslationProvider | null): () => void {
	let stopped = false;
	let timer: NodeJS.Timeout | null = null;

	const tick = async () => {
		if (stopped) return;
		try {
			await refreshOnce(provider);
		} catch (error) {
			logger.warn('ohaasa refresh failed:', String(error));
		} finally {
			if (!stopped) {
				timer = setTimeout(() => void tick(), msUntilNextRefresh(env.OHAASA_REFRESH_AT));
				timer.unref?.();
			}
		}
	};

	void (async () => {
		await backfillFromCache().catch((error) => logger.warn('ohaasa backfill failed:', String(error)));
		const todayKey = ohaasaCacheKey(getTodayDateString());
		const existing = await sharedCache.get(todayKey);
		if (existing) {
			try {
				lastGood = JSON.parse(existing) as DailyHoroscope;
				lastRefreshAt = Date.now();
				lastSource = 'cache-warm';
			} catch {}
		}
		if (!lastGood && !stopped) await tick();
		else if (!stopped) {
			timer = setTimeout(() => void tick(), msUntilNextRefresh(env.OHAASA_REFRESH_AT));
			timer.unref?.();
		}
	})();

	return () => {
		stopped = true;
		if (timer) clearTimeout(timer);
	};
}
