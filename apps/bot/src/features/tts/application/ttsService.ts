import { MemoryCache } from '@sirubot/utils';
import { sleep } from '@sirubot/utils/time';
import type { AppLogger } from '../../../lib/appLogger.ts';

const TTS_PREPARE_BUDGET_MS = 20_000;
const TTS_PROBE_TIMEOUT_MS = 5_000;
const TTS_CLONE_TIMEOUT_MS = 60_000;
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

export type TtsVoiceVisibility = 'private' | 'public';

export interface TtsVoice {
	id: string;
	name: string;
	backend: string;
	languages: string[];
	kind: 'preset' | 'clone';
	available: boolean;
	credit: string | null;
	previewUrl: string | null;
	ttftP50Ms: number | null;
	visibility: TtsVoiceVisibility | null;
	ownerUserId: string | null;
}

export interface TtsListVoicesOptions {
	lang?: string;
	backend?: string;
	/** Hides other users' private clones. Omit to hide every private clone. */
	userId?: string;
	/** Bot owners see every clone. */
	includePrivate?: boolean;
}

export interface TtsCloneInput {
	audio: Blob;
	filename: string;
	name: string;
	ownerUserId: string;
	languages?: string[];
	visibility?: TtsVoiceVisibility;
	referenceText?: string;
}

export interface TtsVoiceRequester {
	requesterUserId: string;
	isAdmin: boolean;
}

export interface TtsVoicePatch {
	name?: string;
	visibility?: TtsVoiceVisibility;
	referenceText?: string;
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
	not_configured: '음성 낭독을 아직 사용할 수 없어요. 봇 운영자에게 문의해 주세요.',
	not_ready: 'TTS 서버가 준비 중이에요. 잠시 후 다시 시도해 주세요.',
	no_backend: '지금 쓸 수 있는 음성 엔진이 없어요. 잠시 후 다시 시도해 주세요.',
	unreachable: 'TTS 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.',
	timeout: '음성을 만드는 데 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.',
	synthesis_failed: '음성을 만들지 못했어요. 잠시 후 다시 시도해 주세요.',
	empty_text: '읽을 문장을 입력해 주세요.',
	voice_not_found: '고른 음성을 찾지 못했어요. 다른 음성을 골라 주세요.',
	clone_not_found: '복제 음성을 찾지 못했어요. 이미 지워졌을 수 있어요.',
	forbidden: '내가 만든 복제 음성만 수정하거나 지울 수 있어요.',
	clone_limit_reached: '만들 수 있는 복제 음성 수를 다 채웠어요. 안 쓰는 음성을 먼저 지워 주세요.',
	invalid_audio: '오디오 파일을 읽지 못했어요. WAV, MP3, OGG, FLAC 파일로 다시 올려 주세요.',
	missing_audio: '복제할 오디오 파일을 올려 주세요.',
	missing_name: '음성 이름을 입력해 주세요.',
	invalid_visibility: '공개 범위는 나만 보기 또는 공개 중에서 골라 주세요.',
	audio_too_large: '오디오 파일이 너무 커요. 20MB 이하 파일을 올려 주세요.',
	bad_response: 'TTS 서버 응답을 이해하지 못했어요. 잠시 후 다시 시도해 주세요.'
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
				lastError = new TtsError('unreachable', `siru_tts prepare unreachable: ${describeError(error)}`);
				if (attempt === 0 && (await this.backoff(null, deadline))) continue;
				break;
			}
			if (res.ok) return parseStream(res);
			const { code, retryAfter } = await parseError(res);
			lastError = new TtsError(code, `siru_tts prepare -> ${res.status}: ${code}`, res.status);
			// The router lost every backend; re-check /readyz before the next request.
			if (code === 'not_ready') this.ready = false;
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
		let voices = this.voiceCache.get(cacheKey);
		if (!voices) {
			try {
				const res = await fetch(`${config.url}/v1/voices${cacheKey ? `?${cacheKey}` : ''}`, {
					signal: AbortSignal.timeout(TTS_PROBE_TIMEOUT_MS)
				});
				if (!res.ok) return [];
				const body = (await res.json()) as { voices?: unknown };
				if (!Array.isArray(body.voices)) return [];
				voices = body.voices.map(parseVoice).filter((voice): voice is TtsVoice => voice !== null);
			} catch {
				return [];
			}
			// Empty results are not cached so a brief outage does not stick for five minutes.
			if (voices.length > 0) this.voiceCache.set(cacheKey, voices);
		}
		if (options.includePrivate) return voices;
		return voices.filter((voice) => voice.visibility !== 'private' || (!!options.userId && voice.ownerUserId === options.userId));
	}

	/** 캐시를 거치지 않고 실패를 그대로 던지는 목록 조회예요. 삭제 대상을 찾을 때는 "0개"와 "서버 장애"를 구분해야 해서 `listVoices`를 쓰지 않아요. */
	public async listOwnedClones(ownerUserId: string): Promise<TtsVoice[]> {
		const config = this.requireConfig();
		const res = await this.send(`${config.url}/v1/voices`, { method: 'GET' }, 'list');
		const body = (await res.json().catch(() => null)) as { voices?: unknown } | null;
		if (!body || !Array.isArray(body.voices)) throw new TtsError('bad_response', 'siru_tts voices response is not a list');
		return body.voices
			.map(parseVoice)
			.filter((voice): voice is TtsVoice => voice !== null && voice.kind === 'clone' && voice.ownerUserId === ownerUserId);
	}

	/** 사용자의 복제 음성을 모두 지워요. 이미 없는 음성(404)은 지운 것으로 세고, 하나가 실패해도 나머지는 계속해요. */
	public async deleteOwnedClones(ownerUserId: string): Promise<{ deleted: number; failed: number }> {
		const voices = await this.listOwnedClones(ownerUserId);
		let deleted = 0;
		let failed = 0;
		for (const voice of voices) {
			try {
				await this.deleteVoice(voice.id, { requesterUserId: ownerUserId, isAdmin: false });
				deleted++;
			} catch (error) {
				if (error instanceof TtsError && error.code === 'clone_not_found') deleted++;
				else failed++;
			}
		}
		return { deleted, failed };
	}

	public async cloneVoice(input: TtsCloneInput): Promise<TtsVoice> {
		const config = this.requireConfig();
		const form = new FormData();
		form.append('audio', input.audio, input.filename);
		form.append('name', input.name);
		form.append('owner_user_id', input.ownerUserId);
		if (input.languages && input.languages.length > 0) form.append('languages', input.languages.join(','));
		if (input.visibility) form.append('visibility', input.visibility);
		if (input.referenceText) form.append('reference_text', input.referenceText);
		const res = await this.send(`${config.url}/v1/voices/clone`, { method: 'POST', body: form }, 'clone');
		const voice = parseVoice(await res.json().catch(() => null));
		if (!voice) throw new TtsError('bad_response', 'siru_tts clone response is not a voice entry');
		this.voiceCache.deleteWhere(() => true);
		return voice;
	}

	public async updateVoice(id: string, requester: TtsVoiceRequester, patch: TtsVoicePatch): Promise<TtsVoice | null> {
		const config = this.requireConfig();
		const res = await this.send(
			`${config.url}/v1/voices/${encodeURIComponent(id)}`,
			{
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					requester_user_id: requester.requesterUserId,
					is_admin: requester.isAdmin,
					...(patch.name !== undefined ? { name: patch.name } : {}),
					...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
					...(patch.referenceText !== undefined ? { reference_text: patch.referenceText } : {})
				})
			},
			'update'
		);
		this.voiceCache.deleteWhere(() => true);
		return parseVoice(await res.json().catch(() => null));
	}

	public async deleteVoice(id: string, requester: TtsVoiceRequester): Promise<void> {
		const config = this.requireConfig();
		const params = new URLSearchParams({ requester_user_id: requester.requesterUserId, is_admin: String(requester.isAdmin) });
		await this.send(`${config.url}/v1/voices/${encodeURIComponent(id)}?${params.toString()}`, { method: 'DELETE' }, 'delete');
		this.voiceCache.deleteWhere(() => true);
	}

	private requireConfig(): TtsConfig {
		const config = this.deps.getTtsConfig();
		if (!config) throw new TtsError('not_configured', 'siru_tts is not configured');
		return config;
	}

	private async send(url: string, init: RequestInit, action: string): Promise<Response> {
		let res: Response;
		try {
			res = await fetch(url, { ...init, signal: AbortSignal.timeout(TTS_CLONE_TIMEOUT_MS) });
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

function describeError(error: unknown): string {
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

function parseVoice(item: unknown): TtsVoice | null {
	if (typeof item !== 'object' || item === null) return null;
	const raw = item as Record<string, unknown>;
	if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
	const optionalString = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null);
	return {
		id: raw.id,
		name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : raw.id,
		backend: typeof raw.backend === 'string' ? raw.backend : '',
		languages: Array.isArray(raw.languages) ? raw.languages.filter((l): l is string => typeof l === 'string') : [],
		kind: raw.kind === 'clone' ? 'clone' : 'preset',
		available: raw.available !== false,
		credit: optionalString(raw.credit),
		previewUrl: optionalString(raw.preview_url),
		ttftP50Ms: typeof raw.ttft_p50_ms === 'number' ? raw.ttft_p50_ms : null,
		visibility: raw.visibility === 'private' || raw.visibility === 'public' ? raw.visibility : null,
		ownerUserId: optionalString(raw.owner_user_id)
	};
}

async function parseError(res: Response): Promise<{ code: string; retryAfter: number | null }> {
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
