import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyMemorySections } from '@sirubot/utils';
import { capMemorySections, findCandidates, tidyUser } from './memoryTidy.js';

const FILE = '# MEMORY.md\n\n## Facts\n- 부산 거주\n- 부산에 살아요\n\n## Preferences\n\n## Commitments';
const TIDIED = '# MEMORY.md\n\n## Facts\n- 부산 거주\n\n## Preferences\n\n## Commitments';
const row = { userId: 'u1', longTerm: FILE, shortTerm: [], shortTermSummary: null, tidiedAt: null, updatedAt: new Date(1_000) };

const userMemory = { findUnique: vi.fn(), updateMany: vi.fn(), upsert: vi.fn() };
const user = { findUnique: vi.fn() };
const db = { userMemory, user } as never;
const provider = { chatCompletion: vi.fn() };

describe('tidyUser', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		userMemory.findUnique.mockResolvedValue(row);
		provider.chatCompletion.mockResolvedValue(TIDIED);
	});

	it('읽은 뒤 바뀌지 않았을 때만 정리한 기억을 써요', async () => {
		userMemory.updateMany.mockResolvedValue({ count: 1 });
		expect(await tidyUser(db, provider, 'u1')).toBe('ok');
		expect(userMemory.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'u1', updatedAt: row.updatedAt } }));
	});

	it('기억을 끈 사용자의 기억은 LLM에 보내지 않아요', async () => {
		user.findUnique.mockResolvedValue({ aiMemoryOptOut: true });
		userMemory.updateMany.mockResolvedValue({ count: 1 });
		expect(await tidyUser(db, provider, 'u1')).toBe('ok');
		expect(provider.chatCompletion).not.toHaveBeenCalled();
		expect(JSON.stringify(userMemory.updateMany.mock.calls)).not.toContain('longTerm');
	});

	it('정리하는 사이 지운 기억을 되살리지 않아요', async () => {
		userMemory.updateMany.mockResolvedValue({ count: 0 });
		expect(await tidyUser(db, provider, 'u1')).toBe('rejected');
		expect(userMemory.updateMany).toHaveBeenCalledTimes(1);
		expect(userMemory.upsert).not.toHaveBeenCalled();
	});

	it('모델이 실패해도 없어진 행을 만들지 않아요', async () => {
		provider.chatCompletion.mockRejectedValue(new Error('down'));
		userMemory.updateMany.mockResolvedValue({ count: 0 });
		expect(await tidyUser(db, provider, 'u1')).toBe('failed');
		expect(userMemory.upsert).not.toHaveBeenCalled();
	});

	it('복호하지 못한 기억은 건드리지 않아요', async () => {
		vi.stubEnv('DATA_ENCRYPTION_KEY', 'current-key');
		userMemory.findUnique.mockResolvedValue({ ...row, longTerm: { $sealed: 'broken' } });
		expect(await tidyUser(db, provider, 'u1')).toBe('failed');
		expect(provider.chatCompletion).not.toHaveBeenCalled();
		expect(userMemory.updateMany).not.toHaveBeenCalled();
		vi.unstubAllEnvs();
	});
});

describe('findCandidates', () => {
	const EMPTY = '# MEMORY.md\n\n## Facts\n\n## Preferences\n\n## Commitments';

	function makeDb(ids: string[]) {
		const queryRaw = vi.fn(async (_strings: TemplateStringsArray, ..._values: unknown[]) => ids.map((userId) => ({ userId })));
		const findMany = vi.fn(async (args: { where: { userId: { in: string[] } } }) =>
			args.where.userId.in.map((userId) => ({ ...row, userId, longTerm: userId === 'u2' ? EMPTY : FILE }))
		);
		return { db: { $queryRaw: queryRaw, userMemory: { findMany } } as never, queryRaw };
	}

	it('정리한 뒤 바뀐 행만 뽾도록 두 시각 컬럼을 비교해요', async () => {
		const { db, queryRaw } = makeDb(['u1']);
		await findCandidates(db, 10);
		const [strings] = queryRaw.mock.calls[0]!;
		expect(strings.join('?')).toContain('"updatedAt" > "tidiedAt"');
	});

	it('항목이 있는 기억만, 정한 수까지만 골라요', async () => {
		const { db } = makeDb(['u1', 'u2', 'u3']);
		expect(await findCandidates(db, 2)).toEqual(['u1', 'u3']);
	});
});

describe('capMemorySections', () => {
	it('섹션 합계가 40을 넘으면 앞 섹션의 오래된 항목부터 지워요', () => {
		const sections = createEmptyMemorySections();
		sections.facts = Array.from({ length: 30 }, (_, i) => `사실 ${i}`);
		sections.preferences = Array.from({ length: 20 }, (_, i) => `선호 ${i}`);
		capMemorySections(sections);
		expect(sections.facts).toHaveLength(20);
		expect(sections.facts[0]).toBe('사실 10');
		expect(sections.preferences).toHaveLength(20);
	});
});
