import { TICKET_TRANSCRIPT_BUCKET, type GreetingConfig, type SponsorBlockSkipSegment } from '@sirubot/utils';
import type { GreetingCardKind } from '@sirubot/utils/birthdayCelebration';
import type {
	DailyHoroscope,
	LyricsResult,
	MemberCardRenderContext,
	OhaasaCardRequest,
	OhaasaTopCardRequest,
	PlaybackEvent,
	ProfileCardRequest,
	StorageUploadResponse,
	VoiceServerCardRequest,
	WeatherCardRequest,
	WrappedCardRequest,
	YouTubeChapter
} from '@sirubot/utils/dataApiContract';
import type { DeliveryCarrier, DeliveryTrackResult } from '@sirubot/utils/delivery';
import type { WeatherResult, WeatherScope } from '@sirubot/utils/weather';
import type { AppLogger } from '../lib/appLogger.ts';
import { dataApiAuthHeaders, gatewayBaseUrl } from '../lib/dataApi.ts';

export type RecentPlaybackError = Pick<PlaybackEvent, 'guildId' | 'nodeId' | 'count' | 'at'> & {
	type: PlaybackEvent['type'] | (string & {});
};

export type {
	LyricsResult,
	MemberCardRenderContext,
	OhaasaCardRequest,
	OhaasaTopCardRequest,
	ProfileCardRequest,
	VoiceServerCardRequest,
	WeatherCardRequest,
	WrappedCardRequest,
	YouTubeChapter
};

export class GatewayDomainError extends Error {
	public constructor(
		public readonly identifier: string,
		message: string
	) {
		super(message);
		this.name = 'GatewayDomainError';
	}
}

/** data-api가 가사를 못 찾았다고 답했는지 (오류가 아니라 검색 결과 없음) */
export function isLyricsNotFound(error: unknown): boolean {
	// 가사 라우트가 내는 코드만 봐요. 일반 404(not_found, data_api_404)는 경로·프록시 문제라 실제 실패로 남겨요.
	return error instanceof GatewayDomainError && error.identifier === 'lyrics_not_found';
}

const GATEWAY_TIMEOUT_MS = 15_000;
const IMAGE_RENDER_TIMEOUT_MS = 20_000;
// data-api 동시 2개 제한 + 애니메이션 WebP 렌더 대기로 여유를 둬요
const MEMBER_CARD_RENDER_TIMEOUT_MS = 30_000;

export interface RenderedImage {
	buffer: Buffer;
	contentType: string;
}

export interface DataApiConfig {
	baseUrl: string | null;
	authKey: string;
}

export interface DataApiClientDeps {
	logger: AppLogger;
	getConfig?: () => DataApiConfig;
}

function resolveDataApiConfig(getConfig?: () => DataApiConfig): DataApiConfig {
	return getConfig ? getConfig() : { baseUrl: gatewayBaseUrl(), authKey: dataApiAuthHeaders().authorization ?? '' };
}

function authHeadersFrom(config: DataApiConfig): Record<string, string> {
	return config.authKey ? { authorization: config.authKey } : {};
}

async function renderImage(logger: AppLogger, path: string, body: unknown, config?: DataApiConfig): Promise<Buffer | null> {
	return (await renderImageTyped(logger, path, body, IMAGE_RENDER_TIMEOUT_MS, config))?.buffer ?? null;
}

async function renderImageTyped(
	logger: AppLogger,
	path: string,
	body: unknown,
	timeoutMs: number,
	config?: DataApiConfig
): Promise<RenderedImage | null> {
	const resolved = config ?? resolveDataApiConfig();
	const base = resolved.baseUrl;
	if (!base) return null;
	try {
		const res = await fetch(`${base}${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', ...authHeadersFrom(resolved) },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (!res.ok) {
			const detail = (await res.text().catch(() => '')).slice(0, 500);
			throw new Error(`data-api ${res.status}${detail ? ` ${detail}` : ''}`);
		}
		const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
		if (!type.startsWith('image/')) throw new Error(`unexpected content-type: ${type}`);
		return { buffer: Buffer.from(await res.arrayBuffer()), contentType: type };
	} catch (error) {
		logger.warn(`[data-api] ${path} failed: ${error instanceof Error ? error.message : String(error)}`);
		return null;
	}
}

async function gatewayGet<T>(path: string, timeoutMs: number = GATEWAY_TIMEOUT_MS, config?: DataApiConfig): Promise<T> {
	const resolved = config ?? resolveDataApiConfig();
	const base = resolved.baseUrl;
	if (!base) throw new Error('data-api disabled');
	const res = await fetch(`${base}${path}`, {
		headers: authHeadersFrom(resolved),
		signal: AbortSignal.timeout(timeoutMs)
	});
	if (!res.ok) {
		let identifier = `data_api_${res.status}`;
		let message = `data-api ${res.status}`;
		try {
			const body = (await res.json()) as { error?: unknown; message?: unknown };
			if (typeof body.error === 'string') identifier = body.error;
			if (typeof body.message === 'string') message = body.message;
		} catch {}
		throw new GatewayDomainError(identifier, message);
	}
	return (await res.json()) as T;
}

async function fetchRecentPlaybackErrors(config?: DataApiConfig): Promise<RecentPlaybackError[]> {
	const status = await gatewayGet<{ playback?: { recentErrors?: RecentPlaybackError[] } }>('/v1/status', 2_000, config);
	return status.playback?.recentErrors ?? [];
}

async function fetchGuildPlaybackErrors(guildId: string, config?: DataApiConfig): Promise<RecentPlaybackError[]> {
	return (await gatewayGet<{ errors: RecentPlaybackError[] }>(`/v1/playback/errors/${guildId}`, 2_000, config)).errors;
}

export async function fetchOhaasaKo(config?: DataApiConfig): Promise<DailyHoroscope> {
	return gatewayGet<DailyHoroscope>('/v1/ohaasa', GATEWAY_TIMEOUT_MS, config);
}

export async function searchLyrics(query: string, config?: DataApiConfig): Promise<LyricsResult[]> {
	const q = query
		.replace(/\(.*?\)|\[.*?\]/g, '')
		.trim()
		.slice(0, 200);
	if (!q) throw new GatewayDomainError('lyrics_not_found', '가사를 찾지 못했어요.');
	const data = await gatewayGet<LyricsResult | LyricsResult[]>(`/v1/lyrics?q=${encodeURIComponent(q)}`, GATEWAY_TIMEOUT_MS, config);
	const results = Array.isArray(data) ? data : [data];
	if (!results?.length || !results[0]?.trackName) throw new GatewayDomainError('lyrics_not_found', '가사를 찾지 못했어요.');
	return results;
}

export async function searchLyricsForTrack(
	track: {
		title: string;
		artist: string;
		durationMs: number;
		sourceName?: string | null;
		videoId?: string | null;
	},
	config?: DataApiConfig,
	{ refresh = false, cachedTranslation = false }: { refresh?: boolean; cachedTranslation?: boolean } = {}
): Promise<LyricsResult[]> {
	const title = track.title.trim().slice(0, 200);
	if (!title) throw new GatewayDomainError('lyrics_not_found', '가사를 찾지 못했어요.');
	const params = new URLSearchParams({
		title,
		artist: track.artist.trim().slice(0, 200),
		durationMs: String(Math.min(24 * 3600_000, Math.max(0, Math.round(track.durationMs))))
	});
	if (track.sourceName) params.set('source', track.sourceName.slice(0, 40));
	if (track.videoId && /^[\w-]{11}$/.test(track.videoId)) params.set('videoId', track.videoId);
	if (refresh) params.set('refresh', '1');
	if (cachedTranslation) params.set('translation', 'cached');
	const data = await gatewayGet<LyricsResult>(`/v1/lyrics?${params}`, GATEWAY_TIMEOUT_MS, config);
	if (!data?.trackName) throw new GatewayDomainError('lyrics_not_found', '가사를 찾지 못했어요.');
	return [data];
}

export async function fetchYouTubeChapters(videoId: string, durationMs: number, config?: DataApiConfig): Promise<YouTubeChapter[]> {
	const roundedDuration = Math.round(durationMs);
	if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) || roundedDuration <= 0 || roundedDuration > 12 * 3600_000) return [];
	const data = await gatewayGet<{ chapters: YouTubeChapter[] }>(
		`/v1/chapters?videoId=${encodeURIComponent(videoId)}&durationMs=${roundedDuration}`,
		GATEWAY_TIMEOUT_MS,
		config
	);
	if (!Array.isArray(data.chapters)) throw new Error('invalid chapters response');
	return data.chapters;
}

export async function fetchSponsorBlockSegments(videoId: string, config?: DataApiConfig): Promise<SponsorBlockSkipSegment[]> {
	if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return [];
	const data = await gatewayGet<{ segments: SponsorBlockSkipSegment[] }>(
		`/v1/sponsorblock/segments?videoId=${encodeURIComponent(videoId)}`,
		GATEWAY_TIMEOUT_MS,
		config
	);
	if (!Array.isArray(data.segments)) throw new Error('invalid SponsorBlock response');
	return data.segments;
}

export async function getSimpleYouTubeSuggestions(query: string, maxResults: number = 10, config?: DataApiConfig): Promise<string[]> {
	const trimmed = query.trim().slice(0, 100);
	if (trimmed.length < 2) return [];
	try {
		const data = await gatewayGet<{ suggestions: string[] }>(
			`/v1/youtube/suggestions?q=${encodeURIComponent(trimmed)}`,
			GATEWAY_TIMEOUT_MS,
			config
		);
		return Array.isArray(data.suggestions) ? data.suggestions.slice(0, maxResults) : [];
	} catch {
		return [];
	}
}

export async function trackDelivery(carrierHint: string, trackingNumber: string, config?: DataApiConfig): Promise<DeliveryTrackResult> {
	return gatewayGet<DeliveryTrackResult>(
		`/v1/delivery/track?carrier=${encodeURIComponent(carrierHint)}&number=${encodeURIComponent(trackingNumber)}`,
		GATEWAY_TIMEOUT_MS,
		config
	);
}

const STORAGE_ROUTE_BY_BUCKET: Record<string, string> = {
	[TICKET_TRANSCRIPT_BUCKET]: 'transcripts'
};

async function uploadObject(
	logger: AppLogger,
	bucket: string,
	key: string,
	bytes: Uint8Array,
	contentType: string,
	config?: DataApiConfig
): Promise<StorageUploadResponse | null> {
	const resolved = config ?? resolveDataApiConfig();
	const base = resolved.baseUrl;
	if (!base) return null;
	const routeBucket = STORAGE_ROUTE_BY_BUCKET[bucket] ?? bucket;
	try {
		const res = await fetch(`${base}/v1/storage/${encodeURIComponent(routeBucket)}/${key.split('/').map(encodeURIComponent).join('/')}`, {
			method: 'PUT',
			headers: { 'content-type': contentType, ...authHeadersFrom(resolved) },
			body: bytes,
			signal: AbortSignal.timeout(IMAGE_RENDER_TIMEOUT_MS)
		});
		if (!res.ok) throw new Error(`data-api storage ${res.status}`);
		return (await res.json()) as StorageUploadResponse;
	} catch (error) {
		logger.warn(`[data-api] storage upload failed for ${bucket}/${key}: ${error instanceof Error ? error.message : String(error)}`);
		return null;
	}
}

export async function searchDeliveryCarriers(query: string, config?: DataApiConfig): Promise<DeliveryCarrier[]> {
	const result = await gatewayGet<{ carriers: DeliveryCarrier[] }>(
		`/v1/delivery/carriers?q=${encodeURIComponent(query)}`,
		GATEWAY_TIMEOUT_MS,
		config
	);
	return result.carriers;
}

export async function fetchWeather(location: string, scope: WeatherScope = 'now', config?: DataApiConfig): Promise<WeatherResult> {
	return gatewayGet<WeatherResult>(`/v1/weather?location=${encodeURIComponent(location)}&scope=${scope}`, GATEWAY_TIMEOUT_MS, config);
}

export function createDataApiClient(deps: DataApiClientDeps) {
	const { logger } = deps;
	const cfg = () => resolveDataApiConfig(deps.getConfig);
	return {
		getConfig: cfg,
		fetchRecentPlaybackErrors: () => fetchRecentPlaybackErrors(cfg()),
		fetchGuildPlaybackErrors: (guildId: string) => fetchGuildPlaybackErrors(guildId, cfg()),
		fetchOhaasaKo: () => fetchOhaasaKo(cfg()),
		searchLyrics: (query: string) => searchLyrics(query, cfg()),
		searchLyricsForTrack: (track: Parameters<typeof searchLyricsForTrack>[0], options?: Parameters<typeof searchLyricsForTrack>[2]) =>
			searchLyricsForTrack(track, cfg(), options),
		fetchYouTubeChapters: (videoId: string, durationMs: number) => fetchYouTubeChapters(videoId, durationMs, cfg()),
		fetchSponsorBlockSegments: (videoId: string) => fetchSponsorBlockSegments(videoId, cfg()),
		getSimpleYouTubeSuggestions: (query: string, maxResults?: number) => getSimpleYouTubeSuggestions(query, maxResults, cfg()),
		trackDelivery: (carrierHint: string, trackingNumber: string) => trackDelivery(carrierHint, trackingNumber, cfg()),
		searchDeliveryCarriers: (query: string) => searchDeliveryCarriers(query, cfg()),
		fetchWeather: (location: string, scope?: WeatherScope) => fetchWeather(location, scope, cfg()),
		renderOhaasaCard: (data: OhaasaCardRequest) => renderImage(logger, '/v1/image/ohaasa', data, cfg()),
		renderOhaasaTopCard: (data: OhaasaTopCardRequest) => renderImage(logger, '/v1/image/ohaasa/top', data, cfg()),
		renderCaptcha: (text: string) => renderImage(logger, '/v1/image/captcha', { text }, cfg()),
		renderWeatherCard: (data: WeatherCardRequest) => renderImage(logger, '/v1/image/weather', data, cfg()),
		renderVoiceServerCard: (data: VoiceServerCardRequest) => renderImage(logger, '/v1/image/voice-server', data, cfg()),
		renderProfileCard: (data: ProfileCardRequest) => renderImage(logger, '/v1/image/profile', data, cfg()),
		renderWrappedCard: (data: WrappedCardRequest) => renderImage(logger, '/v1/image/wrapped', data, cfg()),
		renderMemberCard: (guildId: string, kind: GreetingCardKind, config: GreetingConfig, context: MemberCardRenderContext) =>
			renderImageTyped(logger, '/v1/image/member-card', { guildId, kind, config, context }, MEMBER_CARD_RENDER_TIMEOUT_MS, cfg()),
		uploadObject: (bucket: string, key: string, bytes: Uint8Array, contentType: string) =>
			uploadObject(logger, bucket, key, bytes, contentType, cfg())
	};
}

export type DataApiClient = ReturnType<typeof createDataApiClient>;
