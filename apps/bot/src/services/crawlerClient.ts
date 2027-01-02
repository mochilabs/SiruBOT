import { musicChartSchema, type MusicChart, type MusicChartId } from '@sirubot/utils/charts';
import { chaptersResponseSchema, suggestionsResponseSchema, type YouTubeChapter } from '@sirubot/utils/crawlerContract';
import { emoji } from '@sirubot/utils';
import { AppError } from '../lib/appError.ts';
import { getConfig } from '../lib/config.ts';

const TIMEOUT_MS = 5_000;
// 유튜브와 항공편은 crawler가 바깥 사이트를 읽는 동안 기다려야 해요.
const LOOKUP_TIMEOUT_MS = 15_000;

export interface CrawlerConfig {
	baseUrl: string | null;
	authKey: string;
}

function request(config: CrawlerConfig, path: string, init: RequestInit = {}, timeoutMs = LOOKUP_TIMEOUT_MS): Promise<Response> {
	if (!config.baseUrl) return Promise.reject(new Error('CRAWLER_URL is not set'));
	return fetch(`${config.baseUrl}${path}`, {
		...init,
		headers: { ...init.headers, ...(config.authKey ? { authorization: config.authKey } : {}) },
		signal: AbortSignal.timeout(timeoutMs)
	});
}

async function getJson(config: CrawlerConfig, path: string, timeoutMs?: number): Promise<unknown> {
	const response = await request(config, path, {}, timeoutMs);
	if (!response.ok) throw new Error(`crawler ${response.status}`);
	return response.json();
}

export async function fetchYouTubeChapters(videoId: string, durationMs: number, config = getConfig().crawler): Promise<YouTubeChapter[]> {
	const roundedDuration = Math.round(durationMs);
	if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) || roundedDuration <= 0 || roundedDuration > 12 * 3600_000) return [];
	const data = await getJson(config, `/v1/chapters?videoId=${encodeURIComponent(videoId)}&durationMs=${roundedDuration}`);
	return chaptersResponseSchema.parse(data).chapters;
}

export async function getSimpleYouTubeSuggestions(query: string, maxResults: number = 10, config = getConfig().crawler): Promise<string[]> {
	const trimmed = query.trim().slice(0, 100);
	if (trimmed.length < 2) return [];
	try {
		const data = await getJson(config, `/v1/youtube/suggestions?q=${encodeURIComponent(trimmed)}`);
		return suggestionsResponseSchema.parse(data).suggestions.slice(0, maxResults);
	} catch {
		return [];
	}
}

/** 실패한 응답의 안내 문구를 그대로 보여 줘야 해서 Response를 돌려줘요. */
export function requestFlightStatus(mention: { iata: string; number: string }, config = getConfig().crawler): Promise<Response> {
	return request(config, '/v1/flight/status', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ iata: mention.iata, number: mention.number })
	});
}

export function createCrawlerClient({ getConfig }: { getConfig: () => CrawlerConfig }) {
	return {
		isEnabled: () => getConfig().baseUrl !== null,

		async fetchChart(id: MusicChartId): Promise<MusicChart> {
			try {
				return musicChartSchema.parse(await getJson(getConfig(), `/v1/charts/${id}`, TIMEOUT_MS));
			} catch (cause) {
				throw new AppError('unavailable', `${emoji('error')} 지금은 차트를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.`, {
					ephemeral: true,
					cause
				});
			}
		}
	};
}

export type CrawlerClient = ReturnType<typeof createCrawlerClient>;
