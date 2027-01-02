import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TtsError } from './ttsService.ts';
import type { CacheStore } from '../../../lib/cacheStore.ts';
import { LAB_DAILY_LIMIT, VoiceLab } from './voiceLab.ts';
import type { LabDesign } from './voiceLabClient.ts';

vi.mock('@sirubot/utils/time', async (original) => ({ ...(await original<object>()), sleep: async () => undefined }));

function memoryStore(): Omit<CacheStore, 'isReady'> & { data: Map<string, string> } {
	const data = new Map<string, string>();
	const add = (key: string, by: number) => {
		const next = Number(data.get(key) ?? 0) + by;
		data.set(key, String(next));
		return next;
	};
	return {
		data,
		get: async (key) => data.get(key) ?? null,
		set: async (key, value) => void data.set(key, value),
		delete: async (key) => void data.delete(key),
		claim: async (key) => !data.has(key) && Boolean(data.set(key, '1')),
		increment: async (key) => add(key, 1),
		decrement: async (key) => void add(key, -1)
	};
}

const design = (over: Partial<LabDesign> = {}): LabDesign => ({
	id: 'D1',
	status: 'running',
	queuePosition: 0,
	expiresAt: Math.floor(Date.now() / 1000) + 1800,
	candidates: [{ id: 1, status: 'pending' }],
	...over
});

const client = {
	isEnabled: () => true,
	listVoices: vi.fn(),
	createDesign: vi.fn(),
	getDesign: vi.fn(),
	cancelDesign: vi.fn(),
	saveVoice: vi.fn(),
	deleteVoice: vi.fn(),
	eraseUser: vi.fn()
};
const writer = { isEnabled: () => true, write: vi.fn() };
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
const input = { userId: 'u1', description: '낮은 목소리', language: 'ko' as const, requestId: 'r1' };

let store: ReturnType<typeof memoryStore>;
let lab: VoiceLab;
beforeEach(() => {
	for (const mock of [...Object.values(client), writer.write]) if ('mockReset' in mock) mock.mockReset();
	client.listVoices.mockResolvedValue([]);
	client.createDesign.mockResolvedValue(design());
	client.cancelDesign.mockResolvedValue(undefined);
	writer.write.mockResolvedValue({ allowed: true, prompt: 'A low voice.' });
	store = memoryStore();
	lab = new VoiceLab({ logger, client: client as never, writer, store });
});

describe('VoiceLab.start', () => {
	it('영어 설명만 라우터에 보내고, 횟수를 쓰고, 다시 열 수 있게 초안을 남겨요', async () => {
		expect(await lab.start(input)).toMatchObject({ ok: true, draft: { id: 'D1', description: '낮은 목소리' } });
		expect(client.createDesign).toHaveBeenCalledWith({ userId: 'u1', prompt: 'A low voice.', language: 'ko', idempotencyKey: 'r1' });
		expect(await lab.leftToday('u1')).toBe(LAB_DAILY_LIMIT - 1);
		expect(await lab.draft('u1')).toMatchObject({ id: 'D1' });
	});

	it.each([
		['blocked', () => writer.write.mockResolvedValue({ allowed: false })],
		['failed', () => writer.write.mockRejectedValue(new Error('llm down'))],
		['crowded', () => client.createDesign.mockRejectedValue(new TtsError('lab_queue_full', ''))],
		['down', () => client.createDesign.mockRejectedValue(new TtsError('lab_unavailable', ''))],
		['busy', () => client.createDesign.mockRejectedValue(new TtsError('design_in_progress', ''))]
	] as const)('%s로 끝나면 횟수를 돌려주고 쓴 설명은 남겨요', async (problem, arrange) => {
		arrange();
		expect(await lab.start(input)).toEqual({ ok: false, problem });
		expect(await lab.leftToday('u1')).toBe(LAB_DAILY_LIMIT);
		expect(await lab.lastForm('u1')).toEqual({ description: '낮은 목소리', language: 'ko' });
	});

	it('막힌 설명은 라우터에 보내지 않아요', async () => {
		writer.write.mockResolvedValue({ allowed: false });
		await lab.start(input);
		expect(client.createDesign).not.toHaveBeenCalled();
	});

	it('5개가 다 찼거나, 만드는 중이거나, 횟수를 다 썼으면 LLM을 부르지 않아요', async () => {
		client.listVoices.mockResolvedValueOnce(Array(5).fill({}));
		expect(await lab.start(input)).toEqual({ ok: false, problem: 'full' });
		await lab.start(input);
		writer.write.mockClear();
		client.getDesign.mockResolvedValueOnce(design());
		expect(await lab.start(input)).toEqual({ ok: false, problem: 'busy' });
		client.getDesign.mockResolvedValue(design({ status: 'done' }));
		for (let i = 0; i < LAB_DAILY_LIMIT - 1; i++) expect((await lab.start(input)).ok).toBe(true);
		writer.write.mockClear();
		expect(await lab.start(input)).toEqual({ ok: false, problem: 'daily' });
		expect(writer.write).not.toHaveBeenCalled();
	});

	it('막힌 설명을 계속 보내면 LLM을 더 부르지 않고 쉬게 해요', async () => {
		writer.write.mockResolvedValue({ allowed: false });
		for (let i = 0; i < 10; i++) await lab.start(input);
		expect(await lab.start(input)).toEqual({ ok: false, problem: 'tooOften' });
		expect(writer.write).toHaveBeenCalledTimes(10);
	});
});

describe('VoiceLab.watch', () => {
	it('바뀔 때만 알리고 다 만들면 끝나요', async () => {
		const done = design({ status: 'done', candidates: [{ id: 1, status: 'ready' }] });
		client.getDesign.mockResolvedValueOnce(design()).mockRejectedValueOnce(new TtsError('unreachable', '')).mockResolvedValueOnce(done);
		const onChange = vi.fn(async () => undefined);
		expect(await lab.watch('u1', design({ status: 'queued', queuePosition: 1 }), onChange)).toEqual({ kind: 'finished', design: done });
		expect(onChange).toHaveBeenCalledTimes(2);
	});

	it('작업이 사라지거나, 라우터가 계속 답이 없거나, 봇이 꺼지면 멈춰요', async () => {
		const quiet = async () => undefined;
		client.getDesign.mockRejectedValueOnce(new TtsError('design_not_found', ''));
		expect(await lab.watch('u1', design(), quiet)).toEqual({ kind: 'gone' });
		client.getDesign.mockRejectedValue(new TtsError('unreachable', ''));
		expect(await lab.watch('u1', design(), quiet)).toEqual({ kind: 'down' });
		await lab.stop();
		expect(await lab.watch('u1', design(), quiet)).toEqual({ kind: 'stopped' });
	});
});

describe('VoiceLab 정리', () => {
	it('모두 실패한 작업은 화면이 여럿이어도 횟수를 한 번만 돌려줘요', async () => {
		await lab.start(input);
		client.getDesign.mockResolvedValue(design({ status: 'done' }));
		await lab.start(input);
		const draft = (await lab.draft('u1'))!;
		await Promise.all([lab.settleFailed('u1', draft), lab.settleFailed('u1', draft)]);
		expect(await lab.leftToday('u1')).toBe(LAB_DAILY_LIMIT - 1);
		expect(await lab.draft('u1')).toBeNull();
	});

	it('내 데이터를 지우면 설명과 초안도 지우고, Lab이 없는 라우터는 지울 게 없는 거예요', async () => {
		await lab.start(input);
		client.eraseUser.mockRejectedValueOnce(new TtsError('http_404', '', 404));
		await lab.eraseUser('u1');
		expect(await lab.lastForm('u1')).toBeNull();
		expect(await lab.draft('u1')).toBeNull();
		client.eraseUser.mockRejectedValueOnce(new TtsError('internal_error', '', 500));
		await expect(lab.eraseUser('u1')).rejects.toBeInstanceOf(TtsError);
	});
});
