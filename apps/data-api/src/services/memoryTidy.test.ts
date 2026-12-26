import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tidyUser } from './memoryTidy.js';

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
