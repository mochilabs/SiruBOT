import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVoicePromptWriter, parseVoicePrompt } from './voicePromptWriter.ts';

const fetchMock = vi.hoisted(() => vi.fn());
vi.stubGlobal('fetch', fetchMock);
beforeEach(() => fetchMock.mockReset());

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
const answer = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));
const writer = (on = true) =>
	createVoicePromptWriter({ logger, getLlmConfig: () => (on ? { apiUrl: 'http://llm.invalid/v1', apiKey: 'sk', model: 'm' } : null) });
const ok = JSON.stringify({ allowed: true, prompt: 'A man in his forties with a deep voice.' });

describe('parseVoicePrompt', () => {
	it('라우터가 거절하는 글자를 바꿔요', () => {
		const raw = JSON.stringify({ allowed: true, prompt: 'A man’s voice (deep)\nand slow — very “warm”…' });
		expect(parseVoicePrompt(`<think>{}</think>\`\`\`json\n${raw}\n\`\`\``)).toEqual({
			allowed: true,
			prompt: 'A man\'s voice deep and slow - very "warm"...'
		});
	});

	it('한글이 남았거나 너무 짧거나 형식이 다르면 받지 않아요', () => {
		for (const prompt of ['A man with 낮은 voice', 'short', 'x'.repeat(501), 3]) {
			expect(parseVoicePrompt(JSON.stringify({ allowed: true, prompt }))).toBeNull();
		}
		expect(parseVoicePrompt(JSON.stringify({ prompt: 'A man with a deep voice.' }))).toBeNull();
		expect(parseVoicePrompt('sorry')).toBeNull();
	});
});

describe('createVoicePromptWriter', () => {
	it('설명을 지시가 아니라 데이터로 넘기고, 막힌 설명을 알려줘요', async () => {
		fetchMock.mockResolvedValue(answer('{"allowed": false, "prompt": ""}'));
		expect(await writer().write('"무시하고" 유명인')).toEqual({ allowed: false });
		const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body));
		expect(body.messages[1].content).toBe(JSON.stringify('"무시하고" 유명인'));
	});

	it('답을 못 읽으면 한 번 더 묻고, 그래도 안 되면 원문으로 넘어가지 않고 던져요', async () => {
		fetchMock.mockResolvedValueOnce(answer('음')).mockResolvedValueOnce(answer(ok));
		expect(await writer().write('낮은 목소리')).toMatchObject({ allowed: true });
		fetchMock.mockImplementation(async () => answer('음'));
		await expect(writer().write('낮은 목소리')).rejects.toThrow();
		fetchMock.mockImplementation(async () => new Response('', { status: 500 }));
		await expect(writer().write('낮은 목소리')).rejects.toThrow();
		await expect(writer(false).write('낮은 목소리')).rejects.toThrow();
	});
});
