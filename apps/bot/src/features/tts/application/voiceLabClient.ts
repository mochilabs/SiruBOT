import { describeError, parseError, parseVoice, TtsError, type TtsConfig, type TtsVoice } from './ttsService.ts';

const REQUEST_TIMEOUT_MS = 5_000;
const AUDIO_TIMEOUT_MS = 15_000;
const ERASE_TIMEOUT_MS = 60_000;
const LAB_PREFIX = 'lab:';
const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ULID_TIME_LENGTH = 10;

export type LabLanguage = 'ko' | 'ja' | 'en';

export interface LabCandidate {
	id: number;
	status: 'pending' | 'ready' | 'failed';
}

export interface LabDesign {
	id: string;
	status: 'queued' | 'running' | 'done' | 'failed';
	queuePosition: number;
	expiresAt: number;
	candidates: LabCandidate[];
}

export interface LabVoice extends TtsVoice {
	/** `lab:`을 뺀 ID예요. 버튼에는 `:`을 담을 수 없어요. */
	key: string;
	madeAt: Date | null;
}

export const isLabVoiceId = (voiceId: string): boolean => voiceId.startsWith(LAB_PREFIX);
export const labVoiceId = (key: string): string => `${LAB_PREFIX}${key}`;

/** 라우터는 만든 시각을 따로 주지 않지만, ULID 앞 10자가 만든 시각이에요. */
export function ulidTime(ulid: string): Date | null {
	let ms = 0;
	for (const char of ulid.slice(0, ULID_TIME_LENGTH).toUpperCase()) {
		const digit = ULID_ALPHABET.indexOf(char);
		if (digit === -1) return null;
		ms = ms * 32 + digit;
	}
	const time = new Date(ms);
	return ulid.length < ULID_TIME_LENGTH || Number.isNaN(time.getTime()) ? null : time;
}

export class VoiceLabClient {
	public constructor(private readonly deps: { getTtsConfig: () => TtsConfig | null }) {}

	public isEnabled(): boolean {
		return this.deps.getTtsConfig() !== null;
	}

	public async createDesign(input: { userId: string; prompt: string; language: LabLanguage; idempotencyKey: string }): Promise<LabDesign> {
		return parseDesign(
			await this.json('/v1/lab/designs', {
				method: 'POST',
				body: { user_id: input.userId, prompt: input.prompt, language: input.language, idempotency_key: input.idempotencyKey }
			})
		);
	}

	public async getDesign(userId: string, designId: string): Promise<LabDesign> {
		return parseDesign(await this.json(`/v1/lab/designs/${encodeURIComponent(designId)}${userQuery(userId)}`));
	}

	public async cancelDesign(userId: string, designId: string): Promise<void> {
		await this.send(`/v1/lab/designs/${encodeURIComponent(designId)}${userQuery(userId)}`, { method: 'DELETE' });
	}

	public async candidateAudio(userId: string, designId: string, candidate: number): Promise<Buffer> {
		return this.audio(`/v1/lab/designs/${encodeURIComponent(designId)}/candidates/${candidate}/audio${userQuery(userId)}`);
	}

	public async saveVoice(input: { userId: string; designId: string; candidate: number; name: string }): Promise<LabVoice> {
		return requireVoice(
			await this.json('/v1/lab/voices', {
				method: 'POST',
				body: { user_id: input.userId, design_id: input.designId, candidate_id: String(input.candidate), name: input.name }
			})
		);
	}

	/** 최근에 만든 목소리부터 돌려줘요. */
	public async listVoices(userId: string): Promise<LabVoice[]> {
		const body = (await this.json(`/v1/voices${userQuery(userId)}`)) as { voices?: unknown } | null;
		if (!Array.isArray(body?.voices)) throw new TtsError('bad_response', 'siru_tts voices response is not a list');
		return body.voices
			.filter((voice) => voice?.kind === 'lab' && voice.owner_user_id === userId)
			.map(parseLabVoice)
			.filter((voice): voice is LabVoice => voice !== null)
			.sort((a, b) => b.key.localeCompare(a.key));
	}

	public async previewVoice(userId: string, voiceId: string): Promise<Buffer> {
		return this.audio(`/v1/voices/${encodeURIComponent(voiceId)}/preview${userQuery(userId)}`);
	}

	public async renameVoice(userId: string, voiceId: string, name: string): Promise<LabVoice> {
		return requireVoice(await this.json(`/v1/lab/voices/${encodeURIComponent(voiceId)}`, { method: 'PATCH', body: { user_id: userId, name } }));
	}

	public async deleteVoice(userId: string, voiceId: string): Promise<void> {
		await this.send(`/v1/lab/voices/${encodeURIComponent(voiceId)}${userQuery(userId)}`, { method: 'DELETE' });
	}

	public async eraseUser(userId: string): Promise<void> {
		await this.send(`/v1/lab/users/${encodeURIComponent(userId)}`, { method: 'DELETE' }, ERASE_TIMEOUT_MS);
	}

	private async json(path: string, init?: LabRequest): Promise<unknown> {
		const res = await this.send(path, init);
		return res.json().catch(() => {
			throw new TtsError('bad_response', 'siru_tts lab returned non-JSON body');
		});
	}

	private async audio(path: string): Promise<Buffer> {
		const res = await this.send(path, undefined, AUDIO_TIMEOUT_MS);
		return Buffer.from(await res.arrayBuffer());
	}

	private async send(path: string, init: LabRequest = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
		const config = this.deps.getTtsConfig();
		if (!config) throw new TtsError('not_configured', 'siru_tts is not configured');
		const method = init.method ?? 'GET';
		let res: Response;
		try {
			res = await fetch(`${config.url}${path}`, {
				method,
				...(init.body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.body) } : {}),
				signal: AbortSignal.timeout(timeoutMs)
			});
		} catch (error) {
			throw new TtsError('unreachable', `siru_tts lab ${method} unreachable: ${describeError(error)}`);
		}
		if (res.ok) return res;
		const { code } = await parseError(res);
		throw new TtsError(code, `siru_tts lab ${method} -> ${res.status}: ${code}`, res.status);
	}
}

interface LabRequest {
	method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
	body?: Record<string, unknown>;
}

const userQuery = (userId: string) => `?${new URLSearchParams({ user_id: userId })}`;

const DESIGN_STATUSES: readonly LabDesign['status'][] = ['queued', 'running', 'done', 'failed'];

function parseDesign(raw: unknown): LabDesign {
	const body = raw as Record<string, unknown> | null;
	const status = DESIGN_STATUSES.find((value) => value === body?.status);
	if (typeof body?.id !== 'string' || !status || !Array.isArray(body.candidates) || typeof body.expires_at !== 'number') {
		throw new TtsError('bad_response', 'siru_tts design response is malformed');
	}
	return {
		id: body.id,
		status,
		queuePosition: typeof body.queue_position === 'number' ? body.queue_position : 0,
		expiresAt: body.expires_at,
		candidates: body.candidates.map((candidate: Record<string, unknown>) => ({
			id: Number(candidate.id),
			status: candidate.status === 'ready' || candidate.status === 'failed' ? candidate.status : 'pending'
		}))
	};
}

function parseLabVoice(raw: unknown): LabVoice | null {
	const voice = parseVoice(raw);
	if (!voice || !isLabVoiceId(voice.id)) return null;
	const key = voice.id.slice(LAB_PREFIX.length);
	return { ...voice, key, madeAt: ulidTime(key) };
}

function requireVoice(raw: unknown): LabVoice {
	const voice = parseLabVoice(raw);
	if (!voice) throw new TtsError('bad_response', 'siru_tts lab voice response is malformed');
	return voice;
}
