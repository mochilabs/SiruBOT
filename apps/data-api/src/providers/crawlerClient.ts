import {
	crawlerLyricsResponseSchema,
	lyricsProvidersResponseSchema,
	ohaasaRawSchema,
	type CrawlerLyricsResponse,
	type LyricsProvider
} from '@sirubot/utils/crawlerContract';
import { musicChartSchema, type MusicChart, type MusicChartId } from '@sirubot/utils/charts';
import type { DailyHoroscope } from '@sirubot/utils/dataApiContract';
import type { LyricsTrackQuery } from '@sirubot/utils/lyricsQuery';
import type { z } from 'zod';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('crawler-client');

const OHAASA_TIMEOUT_MS = 30_000;
const CHART_TIMEOUT_MS = 5_000;
const LYRICS_TIMEOUT_MS = 12_000;
const PROVIDERS_TIMEOUT_MS = 2_000;
const PROVIDERS_TTL_MS = 60_000;

let config = { url: 'http://localhost:3005', authKey: '' };
let enabledProviders: ReadonlySet<LyricsProvider> | null = null;
let providersCheckedAt = 0;

export function configureCrawlerClient(url: string, authKey: string | undefined): void {
	config = { url: url.replace(/\/+$/, ''), authKey: authKey ?? '' };
	enabledProviders = null;
	providersCheckedAt = 0;
}

/** 실패는 모두 일반 Error로 던져요. serveCached가 외부 서비스 실패로 세고 502로 답해요. */
async function crawlerGet<T>(path: string, schema: z.ZodType<T>, timeoutMs: number): Promise<T> {
	const response = await fetch(`${config.url}${path}`, {
		headers: config.authKey ? { authorization: config.authKey } : {},
		signal: AbortSignal.timeout(timeoutMs)
	});
	if (!response.ok) throw new Error(`crawler ${response.status} (${path.split('?')[0]})`);
	const parsed = schema.safeParse(await response.json());
	if (!parsed.success) throw new Error(`crawler response did not match the contract (${path.split('?')[0]})`);
	return parsed.data;
}

export function fetchOhaasaRaw(): Promise<DailyHoroscope> {
	return crawlerGet('/v1/ohaasa/raw', ohaasaRawSchema, OHAASA_TIMEOUT_MS);
}

export function fetchMusicChart(id: MusicChartId): Promise<MusicChart> {
	return crawlerGet(`/v1/charts/${id}`, musicChartSchema, CHART_TIMEOUT_MS);
}

const lyrics = (params: URLSearchParams) => crawlerGet(`/v1/lyrics?${params}`, crawlerLyricsResponseSchema, LYRICS_TIMEOUT_MS);

export function searchLyrics(query: string): Promise<CrawlerLyricsResponse> {
	return lyrics(new URLSearchParams({ q: query }));
}

export function searchTrackLyrics(track: LyricsTrackQuery): Promise<CrawlerLyricsResponse> {
	const params = new URLSearchParams({ title: track.title, artist: track.artist, durationMs: String(track.durationMs) });
	if (track.sourceName) params.set('source', track.sourceName);
	if (track.videoId) params.set('videoId', track.videoId);
	return lyrics(params);
}

/** 꺼 둔 제공처의 저장 결과를 거르는 데 써요. crawler에 못 물어보면 마지막 답을, 답이 없었으면 모두 켜진 것으로 봐요. */
export async function lyricsProviderFilter(): Promise<(provider: LyricsProvider) => boolean> {
	if (Date.now() - providersCheckedAt >= PROVIDERS_TTL_MS) {
		providersCheckedAt = Date.now();
		try {
			const { enabled } = await crawlerGet('/v1/lyrics/providers', lyricsProvidersResponseSchema, PROVIDERS_TIMEOUT_MS);
			enabledProviders = new Set(enabled);
		} catch (error) {
			logger.warn(`lyrics provider list unavailable: ${String(error)}`);
		}
	}
	const known = enabledProviders;
	return (provider) => known?.has(provider) ?? true;
}
