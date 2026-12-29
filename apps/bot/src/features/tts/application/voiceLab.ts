import { sleep } from '@sirubot/utils/time';
import { kstDayKey, nextKstTime } from '@sirubot/utils/kst';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';
import { TtsError } from './ttsService.ts';
import type { LabDesign, LabLanguage, LabVoice, VoiceLabClient } from './voiceLabClient.ts';
import type { VoicePromptWriter } from './voicePromptWriter.ts';

export const LAB_VOICE_LIMIT = 5;
export const LAB_DAILY_LIMIT = 5;
export const LAB_CANDIDATE_COUNT = 4;
export const LAB_NAME_MAX = 32;
export const LAB_DESCRIPTION_MIN = 5;
export const LAB_DESCRIPTION_MAX = 200;
export const LAB_LANGUAGES: readonly LabLanguage[] = ['ko', 'ja', 'en'];

/** 막힌 설명은 하루 횟수를 쓰지 않아서, LLM을 끝없이 부르지 못하게 따로 세요. */
const ATTEMPT_LIMIT = 10;
const ATTEMPT_WINDOW_SECONDS = 10 * 60;
const DAY_KEY_TTL_SECONDS = 25 * 60 * 60;
const FORM_TTL_SECONDS = 24 * 60 * 60;
const REFUND_TTL_SECONDS = 60 * 60;
const POLL_MS = 1_000;
/** 상호작용 토큰이 15분이면 끝나서 그 전에 멈춰요. */
const WATCH_MS = 13 * 60_000;
const POLL_FAILURE_LIMIT = 10;

const KEY = 'sirubot:voice-lab';
const usageKey = (userId: string, day: string) => `${KEY}:used:${userId}:${day}`;
const attemptKey = (userId: string) => `${KEY}:attempts:${userId}`;
const formKey = (userId: string) => `${KEY}:form:${userId}`;
const draftKey = (userId: string) => `${KEY}:draft:${userId}`;
const refundKey = (designId: string) => `${KEY}:refund:${designId}`;

export interface LabForm {
	description: string;
	language: LabLanguage;
}

/** 만드는 중이거나 아직 고르지 않은 후보예요. */
export interface LabDraft extends LabForm {
	id: string;
	/** 횟수를 쓴 날이에요. 자정을 넘겨 실패해도 그날 횟수를 돌려줘요. */
	day: string;
}

export interface VoiceLabStore {
	get(key: string): Promise<string | null>;
	set(key: string, value: string, ttlSeconds: number): Promise<void>;
	delete(key: string): Promise<void>;
	claim(key: string, ttlSeconds: number): Promise<boolean>;
	increment(key: string, ttlSeconds: number): Promise<number>;
	decrement(key: string, ttlSeconds: number): Promise<void>;
}

export interface VoiceLabDeps {
	logger: AppLogger;
	client: VoiceLabClient;
	writer: VoicePromptWriter;
	store: VoiceLabStore;
}

export type LabProblem = 'blocked' | 'full' | 'daily' | 'busy' | 'crowded' | 'tooOften' | 'down' | 'failed';
export type LabStart = { ok: true; draft: LabDraft; design: LabDesign } | { ok: false; problem: LabProblem };
export type LabWatchEnd = { kind: 'finished'; design: LabDesign } | { kind: 'gone' } | { kind: 'down' } | { kind: 'stopped' };

const isMaking = (design: LabDesign) => design.status === 'queued' || design.status === 'running';
const codeOf = (error: unknown) => (error instanceof TtsError ? error.code : null);
export const isDesignGone = (error: unknown) => ['design_not_found', 'candidate_not_found', 'forbidden'].includes(codeOf(error) ?? '');

const START_PROBLEMS: Record<string, LabProblem> = {
	design_in_progress: 'busy',
	lab_queue_full: 'crowded',
	lab_unavailable: 'down',
	unreachable: 'down',
	not_configured: 'down',
	// Voice Lab이 없는 예전 라우터예요.
	http_404: 'down'
};

function parseJson<T>(raw: string | null): T | null {
	if (!raw) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

export class VoiceLab implements Stoppable {
	public readonly name = '목소리 만들기 진행 확인';
	private stopped = false;

	public constructor(private readonly deps: VoiceLabDeps) {}

	public async stop(): Promise<void> {
		this.stopped = true;
	}

	public isEnabled(): boolean {
		return this.deps.client.isEnabled() && this.deps.writer.isEnabled();
	}

	public async leftToday(userId: string): Promise<number> {
		const used = Number(await this.deps.store.get(usageKey(userId, kstDayKey())));
		return Math.max(0, LAB_DAILY_LIMIT - Math.max(0, used || 0));
	}

	public nextDailyReset(): Date {
		return nextKstTime(new Date(), 0);
	}

	public async lastForm(userId: string): Promise<LabForm | null> {
		return parseJson<LabForm>(await this.deps.store.get(formKey(userId)));
	}

	public async draft(userId: string): Promise<LabDraft | null> {
		return parseJson<LabDraft>(await this.deps.store.get(draftKey(userId)));
	}

	/** 설명을 쓰기 전에 만들 수 있는지 봐요. 만들 수 있으면 null이에요. */
	public async findProblem(userId: string): Promise<LabProblem | null> {
		const [voices, left, making] = await Promise.all([this.deps.client.listVoices(userId), this.leftToday(userId), this.isMakingNow(userId)]);
		if (voices.length >= LAB_VOICE_LIMIT) return 'full';
		if (making) return 'busy';
		return left === 0 ? 'daily' : null;
	}

	public async start(input: LabForm & { userId: string; requestId: string }): Promise<LabStart> {
		const { userId, description, language } = input;
		const { store, client } = this.deps;
		await store.set(formKey(userId), JSON.stringify({ description, language } satisfies LabForm), FORM_TTL_SECONDS);
		if ((await store.increment(attemptKey(userId), ATTEMPT_WINDOW_SECONDS)) > ATTEMPT_LIMIT) return { ok: false, problem: 'tooOften' };

		const day = kstDayKey();
		let reserved = false;
		try {
			const problem = await this.findProblem(userId);
			if (problem) return { ok: false, problem };
			reserved = true;
			if ((await store.increment(usageKey(userId, day), DAY_KEY_TTL_SECONDS)) > LAB_DAILY_LIMIT) {
				await this.refund(userId, day);
				return { ok: false, problem: 'daily' };
			}
			const written = await this.deps.writer.write(description);
			if (!written.allowed) {
				await this.refund(userId, day);
				return { ok: false, problem: 'blocked' };
			}
			const previous = await this.draft(userId);
			const design = await client.createDesign({ userId, prompt: written.prompt, language, idempotencyKey: input.requestId });
			const draft: LabDraft = { id: design.id, day, description, language };
			const ttl = Math.max(1, design.expiresAt - Math.floor(Date.now() / 1000));
			await store.set(draftKey(userId), JSON.stringify(draft), ttl);
			if (previous && previous.id !== design.id) await this.cancelQuietly(userId, previous.id);
			return { ok: true, draft, design };
		} catch (error) {
			if (reserved) await this.refund(userId, day);
			this.deps.logger.warn(`[voice-lab] 만들기를 시작하지 못했어요 (user ${userId}): ${error}`);
			return { ok: false, problem: START_PROBLEMS[codeOf(error) ?? ''] ?? 'failed' };
		}
	}

	public getDesign(userId: string, designId: string): Promise<LabDesign> {
		return this.deps.client.getDesign(userId, designId);
	}

	/** 바뀔 때마다 `onChange`를 부르고, 다 만들어지거나 사라지면 끝나요. */
	public async watch(userId: string, first: LabDesign, onChange: (design: LabDesign) => Promise<void>): Promise<LabWatchEnd> {
		const deadline = Date.now() + WATCH_MS;
		let design = first;
		let shown = '';
		let failures = 0;
		while (isMaking(design)) {
			const state = JSON.stringify([design.status, design.queuePosition, design.candidates]);
			if (state !== shown) await onChange(design);
			shown = state;
			await sleep(POLL_MS);
			if (this.stopped || Date.now() > deadline) return { kind: 'stopped' };
			try {
				design = await this.deps.client.getDesign(userId, design.id);
				failures = 0;
			} catch (error) {
				if (isDesignGone(error)) return { kind: 'gone' };
				if (++failures >= POLL_FAILURE_LIMIT) return { kind: 'down' };
			}
		}
		return { kind: 'finished', design };
	}

	/** 하나도 만들지 못했으면 횟수를 돌려줘요. 같은 작업을 보는 화면이 여럿이어도 한 번만 돌려줘요. */
	public async settleFailed(userId: string, draft: LabDraft): Promise<void> {
		await this.forgetDraft(userId, draft.id);
		if (await this.deps.store.claim(refundKey(draft.id), REFUND_TTL_SECONDS)) await this.refund(userId, draft.day);
	}

	public async cancel(userId: string, designId: string): Promise<void> {
		await this.forgetDraft(userId, designId);
		await this.cancelQuietly(userId, designId);
	}

	public async forgetDraft(userId: string, designId: string): Promise<void> {
		if ((await this.draft(userId))?.id === designId) await this.deps.store.delete(draftKey(userId));
	}

	public candidateAudio(userId: string, designId: string, candidate: number): Promise<Buffer> {
		return this.deps.client.candidateAudio(userId, designId, candidate);
	}

	public async save(input: { userId: string; designId: string; candidate: number; name: string }): Promise<LabVoice> {
		const voice = await this.deps.client.saveVoice(input);
		await this.forgetDraft(input.userId, input.designId);
		return voice;
	}

	public voices(userId: string): Promise<LabVoice[]> {
		return this.deps.client.listVoices(userId);
	}

	public preview(userId: string, voiceId: string): Promise<Buffer> {
		return this.deps.client.previewVoice(userId, voiceId);
	}

	public rename(userId: string, voiceId: string, name: string): Promise<LabVoice> {
		return this.deps.client.renameVoice(userId, voiceId, name);
	}

	/** 이미 지운 목소리는 지운 것으로 봐요. */
	public async remove(userId: string, voiceId: string): Promise<void> {
		try {
			await this.deps.client.deleteVoice(userId, voiceId);
		} catch (error) {
			if (codeOf(error) !== 'voice_not_found') throw error;
		}
	}

	public async eraseUser(userId: string): Promise<void> {
		await Promise.all([this.deps.store.delete(formKey(userId)), this.deps.store.delete(draftKey(userId))]);
		if (!this.deps.client.isEnabled()) return;
		try {
			await this.deps.client.eraseUser(userId);
		} catch (error) {
			if (codeOf(error) !== 'http_404') throw error;
		}
	}

	private async isMakingNow(userId: string): Promise<boolean> {
		const draft = await this.draft(userId);
		if (!draft) return false;
		try {
			return isMaking(await this.deps.client.getDesign(userId, draft.id));
		} catch (error) {
			if (isDesignGone(error)) return false;
			throw error;
		}
	}

	private refund(userId: string, day: string): Promise<void> {
		return this.deps.store.decrement(usageKey(userId, day), DAY_KEY_TTL_SECONDS);
	}

	private async cancelQuietly(userId: string, designId: string): Promise<void> {
		await this.deps.client.cancelDesign(userId, designId).catch((error) => {
			if (!isDesignGone(error)) this.deps.logger.warn(`[voice-lab] 후보를 지우지 못했어요 (user ${userId}): ${error}`);
		});
	}
}
