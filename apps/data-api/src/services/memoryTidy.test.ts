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

	const TIDIED_AT_FIELD = { name: 'tidiedAt' };

	function makeDb(ids: string[]) {
		const findMany = vi.fn(async ({ skip, take }: { where: object; skip: number; take: number }) =>
			ids.slice(skip, skip + take).map((userId) => ({ ...row, userId, longTerm: userId.startsWith('empty') ? EMPTY : FILE }))
		);
		return { db: { userMemory: { findMany, fields: { tidiedAt: TIDIED_AT_FIELD } } } as never, findMany };
	}

	it('정리한 뒤 바뀐 행만 뽑도록 두 시각 컬럼을 비교해요', async () => {
		const { db, findMany } = makeDb(['u1']);
		await findCandidates(db, 10);
		expect(findMany.mock.calls[0]![0].where).toMatchObject({
			OR: [{ tidiedAt: null }, { updatedAt: { gt: TIDIED_AT_FIELD } }]
		});
	});

	it('빈 기억이 한 쪽을 다 채워도 다음 쪽에서 찾아요', async () => {
		const { db, findMany } = makeDb(['empty1', 'empty2', 'empty3', 'u1']);
		expect(await findCandidates(db, 1)).toEqual(['u1']);
		expect(findMany).toHaveBeenCalledTimes(2);
	});

	it('항목이 있는 기억만, 정한 수까지만 골라요', async () => {
		const { db } = makeDb(['u1', 'empty', 'u3']);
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
