import { MemoryCache } from '@sirubot/utils';
import { sleep } from '@sirubot/utils/time';
import type { AppLogger } from '../../../lib/appLogger.ts';

const TTS_PREPARE_BUDGET_MS = 20_000;
const TTS_PROBE_TIMEOUT_MS = 5_000;
const TTS_RECORDING_TIMEOUT_MS = 60_000;
const TTS_VOICES_TTL_MS = 5 * 60_000;
const TTS_BACKOFF_BASE_MS = 300;
const TTS_DEFAULT_TOKEN_TTL_MS = 60_000;

/** A prepared router stream. `streamUrl` carries a bearer token: never log it. */
export interface TtsStream {
	streamUrl: string;
	streamId: string;
	expiresAt: number;
	voiceId: string;
	backend: string;
	fallbackFrom: string | null;
}

export interface TtsPrepareOptions {
	voiceId?: string;
	guildId?: string;
	userId?: string;
	idempotencyKey?: string;
	prefetch?: boolean;
}

export interface TtsVoice {
	id: string;
	name: string;
	backend: string;
	languages: string[];
	available: boolean;
	credit: string | null;
	previewUrl: string | null;
	ttftP50Ms: number | null;
}

export interface TtsListVoicesOptions {
	lang?: string;
	backend?: string;
}

export class TtsError extends Error {
	public constructor(
		public readonly code: string,
		message: string,
		public readonly status: number | null = null
	) {
		super(message);
		this.name = 'TtsError';
	}
}

const TTS_ERROR_MESSAGES: Record<string, string> = {
	not_configured: '채팅 읽어주기를 아직 쓸 수 없어요. 봇 운영자에게 문의해 주세요.',
	not_ready: '지금은 음성을 만들 수 없어요. 잠시 후 다시 시도해 주세요.',
	no_backend: '지금은 음성을 만들 수 없어요. 잠시 후 다시 시도해 주세요.',
	unreachable: '지금은 음성을 만들 수 없어요. 잠시 후 다시 시도해 주세요.',
	timeout: '음성을 만드는 데 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.',
	synthesis_failed: '음성을 만들지 못했어요. 잠시 후 다시 시도해 주세요.',
	empty_text: '읽을 문장을 입력해 주세요.',
	voice_not_found: '고른 음성을 찾지 못했어요. 다른 음성을 골라 주세요.',
	forbidden: '내가 만든 목소리만 쓸 수 있어요.',
	invalid_name: '이름은 1자에서 32자까지 쓸 수 있어요.',
	bad_response: '지금은 음성을 만들 수 없어요. 잠시 후 다시 시도해 주세요.'
};

/** User-facing Korean text for a TTS failure. */
export function ttsErrorMessage(error: unknown): string {
	const code = error instanceof TtsError ? error.code : null;
	return (code && TTS_ERROR_MESSAGES[code]) ?? '음성 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
}

/** Voice precedence: utterance override → user setting → guild default → router default (undefined). */
export function resolveTtsVoiceId(sources: { override?: string | null; user?: string | null; guild?: string | null }): string | undefined {
	return sources.override ?? sources.user ?? sources.guild ?? undefined;
}

export interface TtsConfig {
	url: string;
}

export interface TtsServiceDeps {
	logger: AppLogger;
	getTtsConfig: () => TtsConfig | null;
}

export class TtsService {
	private ready = false;
	private readonly voiceCache = new MemoryCache<string, TtsVoice[]>({ ttl: TTS_VOICES_TTL_MS, maxSize: 50 });
	private readonly inFlightVoices = new Map<string, Promise<TtsVoice[]>>();

	public constructor(private readonly deps: TtsServiceDeps) {
		if (!deps.getTtsConfig()) {
			deps.logger.warn('[tts] SIRU_TTS_URL 미설정 — 채팅 TTS가 꺼져 있어요.');
		}
	}

	public isEnabled(): boolean {
		return this.deps.getTtsConfig() !== null;
	}

	public async prepare(text: string, options: TtsPrepareOptions = {}): Promise<TtsStream> {
		const config = this.requireConfig();
		await this.ensureReady(config);

		const body = JSON.stringify({
			text,
			language_fallback: true,
			...(options.voiceId ? { voice_id: options.voiceId } : {}),
			...(options.guildId ? { guild_id: options.guildId } : {}),
			...(options.userId ? { user_id: options.userId } : {}),
			...(options.idempotencyKey ? { idempotency_key: options.idempotencyKey } : {}),
			...(options.prefetch ? { prefetch: true } : {})
		});
		const deadline = Date.now() + TTS_PREPARE_BUDGET_MS;
		let lastError: TtsError | null = null;
		for (let attempt = 0; attempt < 2; attempt++) {
			const remaining = deadline - Date.now();
			if (remaining <= 0) break;
			let res: Response;
			try {
				res = await fetch(`${config.url}/tts/prepare`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body,
					signal: AbortSignal.timeout(remaining)
				});
			} catch (error) {
				this.ready = false;
				lastError = new TtsError('unreachable', `siru_tts prepare unreachable: ${describeError(error)}`);
				if (attempt === 0 && (await this.backoff(null, deadline))) continue;
				break;
			}
			if (res.ok) return parseStream(res);
			const { code, retryAfter } = await parseError(res);
			lastError = new TtsError(code, `siru_tts prepare -> ${res.status}: ${code}`, res.status);
			// Re-check /readyz before the next request when the router is unavailable or lost its backends.
			if (code === 'not_ready' || code === 'no_backend' || code === 'timeout' || code === 'unreachable') this.ready = false;
			const retryable = res.status === 502 || res.status === 503;
			if (retryable && attempt === 0 && (await this.backoff(retryAfter, deadline))) continue;
			break;
		}
		throw lastError ?? new TtsError('timeout', 'siru_tts prepare budget exceeded');
	}

	/** Voice catalog. Fails soft to an empty list: pickers just show fewer choices. */
	public async listVoices(options: TtsListVoicesOptions = {}): Promise<TtsVoice[]> {
		const config = this.deps.getTtsConfig();
		if (!config) return [];
		const params = new URLSearchParams();
		const lang = (options.lang ?? '').trim().toLowerCase();
		const backend = (options.backend ?? '').trim().toLowerCase();
		if (lang) params.set('lang', lang);
		if (backend) params.set('backend', backend);
		const cacheKey = params.toString();
		const cached = this.voiceCache.get(cacheKey);
		if (cached) return cached;
		const existing = this.inFlightVoices.get(cacheKey);
		if (existing) return existing;
		const request = (async (): Promise<TtsVoice[]> => {
			try {
				const res = await fetch(`${config.url}/v1/voices${cacheKey ? `?${cacheKey}` : ''}`, {
					signal: AbortSignal.timeout(TTS_PROBE_TIMEOUT_MS)
				});
				if (!res.ok) return [];
				const body = (await res.json()) as { voices?: unknown };
				if (!Array.isArray(body.voices)) return [];
				const voices = body.voices.map(parseVoice).filter((voice): voice is TtsVoice => voice !== null);
				// Empty results are not cached so a brief outage does not stick for five minutes.
				if (voices.length > 0) this.voiceCache.set(cacheKey, voices);
				return voices;
			} catch {
				return [];
			} finally {
				this.inFlightVoices.delete(cacheKey);
			}
		})();
		this.inFlightVoices.set(cacheKey, request);
		return request;
	}

	/** 음성 복제는 없어졌지만, 예전에 올린 녹음은 주인이 지울 수 있어야 해요. 목록을 못 읽으면 "0개"로 착각하지 않게 던져요. */
	public async deleteOwnedRecordings(ownerUserId: string): Promise<{ deleted: number; failed: number }> {
		const config = this.requireConfig();
		const res = await this.send(`${config.url}/v1/voices`, { method: 'GET' }, 'list');
		const body = (await res.json().catch(() => null)) as { voices?: unknown } | null;
		if (!body || !Array.isArray(body.voices)) throw new TtsError('bad_response', 'siru_tts voices response is not a list');
		const params = new URLSearchParams({ requester_user_id: ownerUserId, is_admin: 'false' });
		let deleted = 0;
		let failed = 0;
		for (const raw of body.voices) {
			if (!isRetiredClone(raw) || raw.owner_user_id !== ownerUserId || typeof raw.id !== 'string') continue;
			try {
				await this.send(`${config.url}/v1/voices/${encodeURIComponent(raw.id)}?${params}`, { method: 'DELETE' }, 'delete');
				deleted++;
			} catch (error) {
				if (error instanceof TtsError && error.code === 'clone_not_found') deleted++;
				else failed++;
			}
		}
		return { deleted, failed };
	}

	private requireConfig(): TtsConfig {
		const config = this.deps.getTtsConfig();
		if (!config) throw new TtsError('not_configured', 'siru_tts is not configured');
		return config;
	}

	private async send(url: string, init: RequestInit, action: string): Promise<Response> {
		let res: Response;
		try {
			res = await fetch(url, { ...init, signal: AbortSignal.timeout(TTS_RECORDING_TIMEOUT_MS) });
		} catch (error) {
			throw new TtsError('unreachable', `siru_tts ${action} unreachable: ${describeError(error)}`);
		}
		if (res.ok) return res;
		const { code } = await parseError(res);
		throw new TtsError(code, `siru_tts ${action} -> ${res.status}: ${code}`, res.status);
	}

	/** Readiness gate before the first prepare. A 503 while warming up is normal; the next message checks again. */
	private async ensureReady(config: TtsConfig): Promise<void> {
		if (this.ready) return;
		let res: Response;
		try {
			res = await fetch(`${config.url}/readyz`, { signal: AbortSignal.timeout(TTS_PROBE_TIMEOUT_MS) });
		} catch (error) {
			throw new TtsError('not_ready', `siru_tts readyz unreachable: ${describeError(error)}`);
		}
		if (res.status !== 200) throw new TtsError('not_ready', `siru_tts readyz -> ${res.status}`, res.status);
		this.ready = true;
	}

	/** Waits before a retry. Returns true when the wait fits in the remaining budget. */
	private async backoff(retryAfter: number | null, deadline: number): Promise<boolean> {
		const wait = retryAfter ?? TTS_BACKOFF_BASE_MS;
		const until = Date.now() + wait + Math.floor(Math.random() * 100);
		if (until >= deadline) return false;
		await sleep(until - Date.now());
		return true;
	}
}

export function describeError(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function parseStream(res: Response): Promise<TtsStream> {
	let body: Record<string, unknown>;
	try {
		body = (await res.json()) as Record<string, unknown>;
	} catch {
		throw new TtsError('bad_response', 'siru_tts prepare returned non-JSON body');
	}
	const { stream_url: streamUrl, stream_id: streamId, expires_at: expiresAt, voice_id: voiceId, backend, fallback_from: fallbackFrom } = body;
	if (typeof streamUrl !== 'string' || streamUrl.length === 0) throw new TtsError('bad_response', 'siru_tts prepare response has no stream_url');
	return {
		streamUrl,
		streamId: typeof streamId === 'string' ? streamId : '',
		expiresAt: typeof expiresAt === 'number' && expiresAt > 0 ? expiresAt * 1000 : Date.now() + TTS_DEFAULT_TOKEN_TTL_MS,
		voiceId: typeof voiceId === 'string' ? voiceId : '',
		backend: typeof backend === 'string' ? backend : '',
		fallbackFrom: typeof fallbackFrom === 'string' && fallbackFrom.length > 0 ? fallbackFrom : null
	};
}

/** The router lists leftover clone recordings until they are erased; they can no longer speak. */
function isRetiredClone(item: unknown): item is Record<string, unknown> {
	return typeof item === 'object' && item !== null && (item as Record<string, unknown>).kind === 'clone';
}

export function parseVoice(item: unknown): TtsVoice | null {
	if (typeof item !== 'object' || item === null || isRetiredClone(item)) return null;
	const raw = item as Record<string, unknown>;
	if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
	const optionalString = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null);
	return {
		id: raw.id,
		name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : raw.id,
		backend: typeof raw.backend === 'string' ? raw.backend : '',
		languages: Array.isArray(raw.languages) ? raw.languages.filter((l): l is string => typeof l === 'string') : [],
		available: raw.available !== false,
		credit: optionalString(raw.credit),
		previewUrl: optionalString(raw.preview_url),
		ttftP50Ms: typeof raw.ttft_p50_ms === 'number' ? raw.ttft_p50_ms : null
	};
}

export async function parseError(res: Response): Promise<{ code: string; retryAfter: number | null }> {
	let code = `http_${res.status}`;
	try {
		const body = (await res.json()) as { error?: { code?: unknown } };
		if (typeof body?.error?.code === 'string' && body.error.code.length > 0) code = body.error.code;
	} catch {
		// Not the error envelope: fall back to the status-based code.
	}
	return { code, retryAfter: parseRetryAfter(res.headers.get('retry-after')) };
}

/** Retry-After is either seconds or an HTTP date; anything else falls back to the default backoff. */
function parseRetryAfter(header: string | null): number | null {
	if (!header) return null;
	const seconds = Number(header);
	if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds * 1000));
	const at = Date.parse(header);
	if (Number.isNaN(at)) return null;
	return Math.max(0, at - Date.now());
}
