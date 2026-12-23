import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiMemoryService } from './aiMemoryService.ts';

const { findUnique, upsert, updateMany, userFindUnique, userUpdateMany } = vi.hoisted(() => ({
	findUnique: vi.fn(),
	updateMany: vi.fn(),
	upsert: vi.fn(),
	userFindUnique: vi.fn(),
	userUpdateMany: vi.fn()
}));
const tx = { userMemory: { findUnique, upsert, updateMany }, $queryRaw: vi.fn(async () => []) };
const db = {
	userMemory: { findUnique, upsert, updateMany },
	user: { findUnique: userFindUnique, createMany: vi.fn(), updateMany: userUpdateMany, upsert: vi.fn() },
	$transaction: async (fn: (client: typeof tx) => unknown) => fn(tx)
} as never;
const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() };

beforeEach(() => {
	updateMany.mockReset().mockResolvedValue({ count: 1 });
	logger.error.mockReset();
	userFindUnique.mockReset().mockResolvedValue(null);
	userUpdateMany.mockReset().mockResolvedValue({ count: 1 });
});

describe('AiMemoryService prompt reads', () => {
	beforeEach(() => {
		findUnique.mockReset();
		upsert.mockReset();
	});

	it('loads long and short term memory from one database snapshot', async () => {
		findUnique.mockResolvedValue({
			longTerm: '# MEMORY.md\n\n## Facts\n- 부산 거주\n\n## Preferences\n\n## Commitments',
			shortTerm: [{ q: '안녕', a: '반가워요', at: 0, channelId: 'channel' }]
		});
		const prompt = await new AiMemoryService({ db, logger }).buildPromptBlock('user');
		expect(findUnique).toHaveBeenCalledTimes(1);
		expect(findUnique).toHaveBeenCalledWith({ where: { userId: 'user' } });
		expect(prompt).toContain('부산 거주');
		expect(prompt).toContain('사용자: 안녕');
		expect(prompt).toContain('시루: 반가워요');
	});

	it('압축 요약이 있으면 프롬프트 블록에 포함한다', async () => {
		findUnique.mockResolvedValue({
			longTerm: '# MEMORY.md\n\n## Facts\n- 부산 거주\n\n## Preferences\n\n## Commitments',
			shortTerm: [],
			shortTermSummary: '사용자는 부산에 살고 재즈를 좋아해요.'
		});
		const prompt = await new AiMemoryService({ db, logger }).buildPromptBlock('user');
		expect(prompt).toContain('## 최근 대화 요약 (압축)');
		expect(prompt).toContain('사용자는 부산에 살고 재즈를 좋아해요.');
	});

	it.each([[{ text: '재즈 선호', at: 0 }], JSON.stringify([{ text: '재즈 선호', at: 0 }])])(
		'keeps compatibility with legacy stored memory: %j',
		async (longTerm) => {
			findUnique.mockResolvedValue({ longTerm, shortTerm: [], shortTermSummary: null });
			const prompt = await new AiMemoryService({ db, logger }).buildPromptBlock('user');
			expect(findUnique).toHaveBeenCalledTimes(1);
			expect(prompt).toContain('# MEMORY.md');
			expect(prompt).toContain('재즈 선호');
		}
	);

	it('남의 글을 보고 쓴 답변은 다음 프롬프트에 넣지 않는다', async () => {
		findUnique.mockResolvedValue({
			longTerm: null,
			shortTerm: [{ q: '이 글 요약해줘', a: '주입된 답변', at: 0, channelId: 'channel', tainted: true }]
		});
		const prompt = await new AiMemoryService({ db, logger }).buildPromptBlock('user');
		expect(prompt).toContain('사용자: 이 글 요약해줘');
		expect(prompt).not.toContain('주입된 답변');
	});

	it('returns no prompt block when there is no stored memory', async () => {
		findUnique.mockResolvedValue(null);
		expect(await new AiMemoryService({ db, logger }).buildPromptBlock('user')).toBeNull();
		expect(findUnique).toHaveBeenCalledTimes(1);
	});
});

const FILE = '# MEMORY.md\n\n## Facts\n- 부산 거주\n\n## Preferences\n\n## Commitments';
const turn = (q: string, at: number) => ({ q, a: '네', at, channelId: 'c' });

describe('AiMemoryService 승격', () => {
	beforeEach(() => {
		findUnique.mockReset();
		upsert.mockReset();
	});

	const service = () => new AiMemoryService({ db, logger });
	const written = () => upsert.mock.calls[0]![0].update;

	it('승격 원재료로 저장된 턴과 요약을 한 번에 읽는다', async () => {
		findUnique.mockResolvedValue({ longTerm: FILE, shortTerm: [turn('안녕', 0), null, turn('취미는?', 1)], shortTermSummary: '  요약본  ' });
		const snapshot = (await service().readForPromotion('user'))!;
		expect(snapshot.turns.map(({ q }) => q)).toEqual(['안녕', '취미는?']);
		expect(snapshot).toMatchObject({ file: FILE, summary: '요약본' });
		expect(findUnique).toHaveBeenCalledTimes(1);
	});

	it('새 항목만 더하고 압축한 턴을 요약으로 바꾸며, 그사이 들어온 턴은 남긴다', async () => {
		findUnique.mockResolvedValueOnce({ longTerm: FILE, shortTerm: [turn('하나', 1), turn('둘', 2)], shortTermSummary: null });
		const snapshot = (await service().readForPromotion('user'))!;
		findUnique.mockResolvedValue({ longTerm: FILE, shortTerm: [turn('하나', 1), turn('둘', 2), turn('셋', 3)], shortTermSummary: null });

		const added = await service().applyPromotion('user', snapshot, {
			entries: [
				{ category: 'facts', text: '부산 거주' },
				{ category: 'facts', text: '서울에서 일함' },
				{ category: 'nonsense' as never, text: '잘못된 카테고리' }
			],
			summary: ' 압축 요약 '
		});

		expect(added).toBe(1);
		expect(written().longTerm).toContain('서울에서 일함');
		expect(written().shortTerm.map(({ q }: { q: string }) => q)).toEqual(['셋']);
		expect(written().shortTermSummary).toBe('압축 요약');
	});

	it.each([
		['모두 지웠으면', { longTerm: null, shortTerm: [], shortTermSummary: null }],
		['계정 데이터를 지워 행이 없으면', null],
		['장기 기억만 지웠으면', { longTerm: null, shortTerm: [turn('하나', 1)], shortTermSummary: null }],
		['단기 기억만 지웠으면', { longTerm: FILE, shortTerm: [], shortTermSummary: null }]
	])('모델이 답하는 사이 %s 결과를 버린다', async (_name, current) => {
		findUnique.mockResolvedValueOnce({ longTerm: FILE, shortTerm: [turn('하나', 1)], shortTermSummary: null });
		const snapshot = (await service().readForPromotion('user'))!;
		findUnique.mockResolvedValue(current);
		const promoted = { entries: [{ category: 'facts' as const, text: '서울에서 일함' }], summary: '요약' };
		expect(await service().applyPromotion('user', snapshot, promoted)).toBeNull();
		expect(upsert).not.toHaveBeenCalled();
	});
});

describe('AiMemoryService 삭제와 턴 저장', () => {
	beforeEach(() => {
		findUnique.mockReset();
		upsert.mockReset();
	});

	it('답변하는 사이 기억을 지웠으면 그 턴을 저장하지 않고, 처음부터 비어 있었으면 저장한다', async () => {
		const service = new AiMemoryService({ db, logger });
		findUnique.mockResolvedValue({ longTerm: null, shortTerm: [], shortTermSummary: null });
		await service.pushTurn('user', 'c', 'q', 'a', { hadMemory: true });
		expect(upsert).not.toHaveBeenCalled();
		await service.pushTurn('user', 'c', 'q', 'a', { hadMemory: false });
		expect(upsert).toHaveBeenCalledTimes(1);
	});

	it('forgetAll은 한 번에 비우고 없는 행을 만들지 않는다', async () => {
		await new AiMemoryService({ db, logger }).forgetAll('user');
		expect(updateMany).toHaveBeenCalledTimes(1);
		expect(upsert).not.toHaveBeenCalled();
	});

	it('복호하지 못한 기억은 덮어쓰지 않고 오류를 남긴다', async () => {
		vi.stubEnv('DATA_ENCRYPTION_KEY', 'other-key');
		await new AiMemoryService({ db, logger }).saveFact('user', 'facts', '부산에 살아요');
		const { longTerm } = upsert.mock.calls[0]![0].update;
		upsert.mockClear();
		vi.stubEnv('DATA_ENCRYPTION_KEY', 'current-key');
		findUnique.mockResolvedValue({ userId: 'user', longTerm, shortTerm: [], shortTermSummary: null });

		const service = new AiMemoryService({ db, logger });
		await expect(service.saveFact('user', 'facts', '새 사실')).rejects.toThrow('읽지 못해서');
		await expect(service.pushTurn('user', 'c', 'q', 'a')).rejects.toThrow('읽지 못해서');
		expect(upsert).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledTimes(2);
		vi.unstubAllEnvs();
	});
});

describe('AiMemoryService encryption at rest', () => {
	beforeEach(() => {
		findUnique.mockReset();
		upsert.mockReset();
		vi.stubEnv('DATA_ENCRYPTION_KEY', 'bot-test-data-key');
		return () => vi.unstubAllEnvs();
	});

	it('DB에는 암호문만 쓰고, 읽을 때는 원문으로 돌려줘요', async () => {
		const service = new AiMemoryService({ db, logger });
		findUnique.mockResolvedValue(null);
		await service.saveFact('user', 'facts', '부산에 살아요');
		await service.pushTurn('user', 'channel', '비밀 질문', '비밀 답');

		const written = upsert.mock.calls.map(([args]) => JSON.stringify(args));
		expect(written.join('\n')).not.toMatch(/부산|비밀/);

		const longTerm = upsert.mock.calls[0]![0].update.longTerm;
		findUnique.mockResolvedValue({ userId: 'user', longTerm, shortTerm: upsert.mock.calls[1]![0].update.shortTerm, shortTermSummary: null });
		const prompt = await service.buildPromptBlock('user');
		expect(prompt).toContain('부산에 살아요');
		expect(prompt).toContain('사용자: 비밀 질문');
	});
});

describe('AiMemoryService privacy', () => {
	beforeEach(() => {
		findUnique.mockReset();
		upsert.mockReset();
	});

	it('끈 사용자는 기억을 읽지도 저장하지도 않는다', async () => {
		userFindUnique.mockResolvedValue({ aiMemoryOptOut: true });
		const service = new AiMemoryService({ db, logger });
		expect(await service.buildPromptBlock('user')).toBeNull();
		expect(await service.readForPromotion('user')).toBeNull();
		expect(await service.pushTurn('user', 'c', 'q', 'a')).toBe(false);
		expect(await service.applyPromotion('user', { file: '', summary: null, turns: [] }, { entries: [], summary: '요약' })).toBeNull();
		await expect(service.saveFact('user', 'facts', '부산 거주')).rejects.toThrow();
		expect(findUnique).not.toHaveBeenCalled();
		expect(upsert).not.toHaveBeenCalled();
	});

	it('안내는 처음 한 번만 true다', async () => {
		const service = new AiMemoryService({ db, logger });
		expect(await service.claimFirstNotice('user')).toBe(true);
		userUpdateMany.mockResolvedValue({ count: 0 });
		expect(await service.claimFirstNotice('user')).toBe(false);
	});

	it('forgetExact는 정확히 일치하는 항목 하나만 지운다', async () => {
		findUnique.mockResolvedValue({ longTerm: '# MEMORY.md\n\n## Facts\n- 부산 거주\n- 부산 거주 (확인)\n\n## Preferences\n\n## Commitments' });
		const service = new AiMemoryService({ db, logger });
		expect(await service.forgetExact('user', 'facts', '부산 거주')).toBe(true);
		expect(upsert).toHaveBeenCalledTimes(1);
		const written = JSON.stringify(upsert.mock.calls[0]);
		expect(written).toContain('부산 거주 (확인)');
		expect(await service.forgetExact('user', 'facts', '없는 항목')).toBe(false);
		expect(upsert).toHaveBeenCalledTimes(1);
	});
});
