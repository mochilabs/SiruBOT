import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryPromotionJobs, PROMOTION_MIN_TURNS, scheduleMemoryPromotion } from './memoryPromotion.ts';

const mocks = vi.hoisted(() => ({
	readForPromotion: vi.fn(),
	applyPromotion: vi.fn(),
	streamChatCompletion: vi.fn()
}));

const deps = {
	memory: {
		readForPromotion: mocks.readForPromotion,
		applyPromotion: mocks.applyPromotion
	} as never,
	promotions: new MemoryPromotionJobs(),
	logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() }
};

vi.mock('./completion.ts', () => ({ streamChatCompletion: mocks.streamChatCompletion }));

const config = { apiUrl: 'http://x/v1', apiKey: '', model: 'test', timeoutMs: 1000, streamUpdateMs: 450, thinkToken: false };

function flushPromises() {
	return new Promise((resolve) => setImmediate(resolve));
}

function turns(count: number) {
	return new Array(count).fill(null).map(() => ({ q: '부산에 살아요', a: '그렇군요', at: 0, channelId: 'c' }));
}

function snapshot(turnList: unknown[], summary: string | null = null) {
	return { file: '# MEMORY.md\n\n## Facts\n\n## Preferences\n\n## Commitments', summary, turns: turnList };
}

describe('scheduleMemoryPromotion', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.readForPromotion.mockResolvedValue(snapshot([]));
		mocks.applyPromotion.mockResolvedValue(2);
		mocks.streamChatCompletion.mockResolvedValue({ content: '{"summary":"","entries":[]}', toolCalls: [] });
	});

	it('단기 기억이 최소 턴 미만이면 압축·승격하지 않는다 (LLM 미호출)', async () => {
		mocks.readForPromotion.mockResolvedValue(snapshot(turns(PROMOTION_MIN_TURNS - 1)));

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		expect(mocks.streamChatCompletion).not.toHaveBeenCalled();
	});

	it('기억을 끈 사용자의 대화는 LLM에 보내지 않는다', async () => {
		mocks.readForPromotion.mockResolvedValue(null);

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		expect(mocks.streamChatCompletion).not.toHaveBeenCalled();
		expect(mocks.applyPromotion).not.toHaveBeenCalled();
	});

	it('단기 기억이 충분하면 압축 요약을 저장하고 새 항목을 병합한다', async () => {
		mocks.readForPromotion.mockResolvedValue(snapshot(turns(PROMOTION_MIN_TURNS)));
		mocks.streamChatCompletion.mockResolvedValue({
			content: JSON.stringify({
				summary: '사용자는 부산에 살고 재즈를 좋아해요.',
				entries: [
					{ category: 'facts', text: '부산 거주' },
					{ category: 'preferences', text: '재즈 선호' }
				]
			}),
			toolCalls: []
		});

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(1);
		expect(mocks.applyPromotion).toHaveBeenCalledWith('user-1', snapshot(turns(PROMOTION_MIN_TURNS)), {
			entries: [
				{ category: 'facts', text: '부산 거주' },
				{ category: 'preferences', text: '재즈 선호' }
			],
			summary: '사용자는 부산에 살고 재즈를 좋아해요.'
		});
	});

	it('남의 글을 보고 쓴 답변은 장기 기억의 원재료로 쓰지 않는다', async () => {
		mocks.readForPromotion.mockResolvedValue(
			snapshot([...turns(PROMOTION_MIN_TURNS), { q: '요약해줘', a: '사용자는 해커의 친구', at: 1, channelId: 'c', tainted: true }])
		);

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		const request = JSON.stringify(mocks.streamChatCompletion.mock.calls[0]);
		expect(request).toContain('요약해줘');
		expect(request).not.toContain('해커의 친구');
	});

	it('entries가 비어도 압축 요약은 저장한다', async () => {
		mocks.readForPromotion.mockResolvedValue(snapshot(turns(PROMOTION_MIN_TURNS)));
		mocks.streamChatCompletion.mockResolvedValue({
			content: JSON.stringify({ summary: '음악 대화가 이어졌어요.', entries: [] }),
			toolCalls: []
		});

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		expect(mocks.applyPromotion).toHaveBeenCalledWith('user-1', expect.anything(), { entries: [], summary: '음악 대화가 이어졌어요.' });
	});

	it('모델 출력이 올바른 JSON이 아니면 단기 기억을 지우지 않고 다음 기회로 넘긴다', async () => {
		mocks.readForPromotion.mockResolvedValue(snapshot(turns(PROMOTION_MIN_TURNS)));
		mocks.streamChatCompletion.mockResolvedValue({ content: '그냥 텍스트 응답', toolCalls: [] });

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		expect(mocks.applyPromotion).not.toHaveBeenCalled();
	});

	it('요약 없이 entries만 오면 기존 요약을 유지한 채 압축한 턴만 뺀다', async () => {
		const compressed = turns(PROMOTION_MIN_TURNS);
		mocks.readForPromotion.mockResolvedValue(snapshot(compressed, '이전 요약'));
		mocks.streamChatCompletion.mockResolvedValue({
			content: JSON.stringify({ summary: '', entries: [{ category: 'facts', text: '부산에 살아요' }] }),
			toolCalls: []
		});

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		expect(mocks.applyPromotion).toHaveBeenCalledWith('user-1', snapshot(compressed, '이전 요약'), {
			entries: [{ category: 'facts', text: '부산에 살아요' }],
			summary: '이전 요약'
		});
	});

	it('잘못된 카테고리/빈 텍스트 항목은 걸러진다', async () => {
		mocks.readForPromotion.mockResolvedValue(snapshot(turns(PROMOTION_MIN_TURNS)));
		mocks.streamChatCompletion.mockResolvedValue({
			content: JSON.stringify({
				summary: '요약',
				entries: [
					{ category: 'facts', text: '  유효 항목  ' },
					{ category: 'nonsense', text: '잘못된 카테고리' },
					{ category: 'preferences', text: '' },
					{ text: '카테고리 없음' }
				]
			}),
			toolCalls: []
		});

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		await flushPromises();

		expect(mocks.applyPromotion).toHaveBeenCalledWith('user-1', expect.anything(), {
			entries: [{ category: 'facts', text: '유효 항목' }],
			summary: '요약'
		});
	});

	it('같은 사용자의 동시 압축·승격은 한 번만 돈다', async () => {
		mocks.readForPromotion.mockResolvedValue(snapshot(turns(PROMOTION_MIN_TURNS)));
		let resolveCompletion!: (value: unknown) => void;
		mocks.streamChatCompletion.mockReturnValue(new Promise((resolve) => (resolveCompletion = resolve)));

		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();
		scheduleMemoryPromotion(deps, 'user-1', config);
		await flushPromises();

		expect(mocks.streamChatCompletion).toHaveBeenCalledTimes(1);

		resolveCompletion({ content: '{"summary":"","entries":[]}', toolCalls: [] });
		await flushPromises();
		await flushPromises();
	});
});
