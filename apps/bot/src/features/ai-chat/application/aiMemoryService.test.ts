import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiMemoryService } from './aiMemoryService.ts';

const { findUnique, upsert, updateMany, userFindUnique, userUpdateMany } = vi.hoisted(() => ({
	findUnique: vi.fn(),
	updateMany: vi.fn(),
	upsert: vi.fn(),
	userFindUnique: vi.fn(),
	userUpdateMany: vi.fn()
}));
const executeRaw = vi.fn(async () => 0);
const tx = { userMemory: { findUnique, upsert, updateMany }, $queryRaw: vi.fn(async () => []), $executeRaw: executeRaw };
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
		['단기 기억만 지웠으면', { longTerm: FILE, shortTerm: [], shortTermSummary: null }],
		['대화 하나만 지웠으면', { longTerm: FILE, shortTerm: [turn('둘', 2)], shortTermSummary: '옛 요약' }],
		['요약만 지웠으면', { longTerm: FILE, shortTerm: [turn('하나', 1), turn('둘', 2)], shortTermSummary: null }]
	])('모델이 답하는 사이 %s 결과를 버린다', async (_name, current) => {
		findUnique.mockResolvedValueOnce({ longTerm: FILE, shortTerm: [turn('하나', 1), turn('둘', 2)], shortTermSummary: '옛 요약' });
		const snapshot = (await service().readForPromotion('user'))!;
		findUnique.mockResolvedValue(current);
		const promoted = { entries: [{ category: 'facts' as const, text: '서울에서 일함' }], summary: '요약' };
		expect(await service().applyPromotion('user', snapshot, promoted)).toBeNull();
		expect(upsert).not.toHaveBeenCalled();
	});
});

describe('AiMemoryService 승격 중 턴이 밀려난 경우', () => {
	it('새 턴 때문에 오래된 턴이 밀려나도 결과를 저장한다', async () => {
		findUnique.mockReset();
		upsert.mockReset();
		const turns = Array.from({ length: 9 }, (_, index) => turn(`질문 ${index}`, index));
		findUnique.mockResolvedValueOnce({ longTerm: FILE, shortTerm: turns.slice(0, 8), shortTermSummary: null });
		const service = new AiMemoryService({ db, logger });
		const snapshot = (await service.readForPromotion('user'))!;
		findUnique.mockResolvedValue({ longTerm: FILE, shortTerm: turns.slice(1), shortTermSummary: null });
		expect(await service.applyPromotion('user', snapshot, { entries: [], summary: '요약' })).toBe(0);
		expect(upsert.mock.calls[0]![0].update.shortTerm).toEqual([turns[8]]);
	});
});

describe('AiMemoryService 문구로 잊기', () => {
	const stored = {
		longTerm: '# MEMORY.md\n\n## Facts\n- 부산 거주 (2026-10-01 확인)\n- 재즈 선호\n\n## Preferences\n\n## Commitments',
		shortTerm: [turn('나 부산  거주 중이야', 1), { ...turn('내가 어디 살지?', 2), a: '부산 거주라고 하셨어요' }, turn('노래 추천해줘', 3)],
		shortTermSummary: '사용자는 부산 거주 중이고 재즈를 좋아해요.'
	};
	const service = () => new AiMemoryService({ db, logger });
	const written = () => upsert.mock.calls[0]![0].update;

	beforeEach(() => {
		upsert.mockReset();
		findUnique.mockReset().mockResolvedValue(stored);
	});

	it.each(['부산 거주', '부산 거주 (2026-10-01 확인)'])('"%s"가 나온 최근 대화와 요약도 함께 지운다', async (match) => {
		expect(await service().forgetFact('user', match)).toEqual({
			entries: ['부산 거주 (2026-10-01 확인)'],
			turns: 2,
			summaryCleared: true
		});
		expect(written().longTerm).not.toContain('부산');
		expect(written().longTerm).toContain('재즈 선호');
		expect(written().shortTerm.map(({ q }: { q: string }) => q)).toEqual(['노래 추천해줘']);
		expect(written().shortTermSummary).toBeNull();
	});

	it('패널에서 고른 항목도 최근 대화와 요약에서 함께 지운다', async () => {
		expect(await service().forgetExact('user', 'facts', '부산 거주 (2026-10-01 확인)')).toBe(true);
		expect(written().shortTerm).toHaveLength(1);
		expect(written().shortTermSummary).toBeNull();
	});

	it('장기 기억에 없고 최근 대화에만 있어도 지운다', async () => {
		expect(await service().forgetFact('user', '노래 추천')).toEqual({ entries: [], turns: 1, summaryCleared: false });
		expect(written()).not.toHaveProperty('longTerm');
		expect(written()).not.toHaveProperty('shortTermSummary');
	});

	it('어디에도 없으면 아무것도 쓰지 않는다', async () => {
		expect(await service().forgetFact('user', '없는 말')).toEqual({ entries: [], turns: 0, summaryCleared: false });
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

	it('mutate는 신규 사용자 동시 저장도 advisory lock으로 직렬화한다', async () => {
		executeRaw.mockClear();
		let stored: { userId: string; longTerm: unknown; shortTerm: unknown; shortTermSummary: string | null } | null = null;
		let lockChain = Promise.resolve();
		let releaseCurrent: (() => void) | undefined;
		const userMemoryRepo = {
			findUnique: vi.fn(async () => (stored ? { ...stored } : null)),
			upsert: vi.fn(async ({ update }: { update: Record<string, unknown> }) => {
				stored = {
					userId: 'new-user',
					longTerm: update.longTerm ?? stored?.longTerm ?? null,
					shortTerm: update.shortTerm ?? stored?.shortTerm ?? [],
					shortTermSummary: (update.shortTermSummary as string | null | undefined) ?? stored?.shortTermSummary ?? null
				};
				return stored;
			}),
			updateMany
		};
		const lockedDb = {
			userMemory: userMemoryRepo,
			user: { findUnique: userFindUnique, createMany: vi.fn(), updateMany: userUpdateMany, upsert: vi.fn() },
			$transaction: async (fn: (client: typeof tx) => unknown) => {
				const prev = lockChain;
				let release!: () => void;
				lockChain = new Promise<void>((resolve) => {
					release = resolve;
				});
				await prev;
				releaseCurrent = release;
				try {
					return await fn({
						userMemory: userMemoryRepo,
						$queryRaw: tx.$queryRaw,
						$executeRaw: executeRaw
					} as unknown as typeof tx);
				} finally {
					releaseCurrent();
				}
			}
		} as never;

		const service = new AiMemoryService({ db: lockedDb, logger });
		await Promise.all([service.saveFact('new-user', 'facts', '서울 거주'), service.saveFact('new-user', 'facts', '고양이 집사')]);
		expect(executeRaw).toHaveBeenCalledTimes(2);
		const entries = await service.listEntries('new-user');
		expect(entries.map((entry) => entry.text)).toEqual(['서울 거주', '고양이 집사']);
	});

	it('mutate는 advisory lock 뒤에 행 lock을 걸어 data-api 정리 쓰기와 배타적이에요', async () => {
		const order: string[] = [];
		executeRaw.mockClear();
		executeRaw.mockImplementationOnce(async () => (order.push('advisory'), 0));
		const rowLock = tx.$queryRaw as ReturnType<typeof vi.fn>;
		rowLock.mockClear();
		rowLock.mockImplementationOnce(async (...args: unknown[]) => {
			order.push('row-lock');
			const [query, userId] = args as [TemplateStringsArray, string];
			expect(query.join('')).toContain('FOR UPDATE');
			expect(userId).toBe('user');
			return [];
		});
		findUnique.mockResolvedValue(null);
		await new AiMemoryService({ db, logger }).saveFact('user', 'facts', '부산 거주');
		expect(order).toEqual(['advisory', 'row-lock']);
		expect(executeRaw).toHaveBeenCalledTimes(1);
		expect(rowLock).toHaveBeenCalledTimes(1);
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
