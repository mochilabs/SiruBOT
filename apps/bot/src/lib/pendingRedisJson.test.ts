import { createRedisSigning, wrapRedisMessage } from '@sirubot/utils/redisEnvelope';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consumeSignedPendingJson } from './pendingRedisJson.ts';

const signing = createRedisSigning('test-key', { mode: 'strict' });
const NOW = new Date('2026-12-22T00:00:00Z');

function setup(raw: string) {
	const store = { getCacheValue: vi.fn(async () => raw), deleteCacheValue: vi.fn(async () => 1) };
	const logger = { warn: vi.fn(), debug: vi.fn() };
	return { store, logger, consume: (key: string) => consumeSignedPendingJson(store, key, signing, logger, '테스트') };
}

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

describe('consumeSignedPendingJson', () => {
	it('pending 키의 수명(120초)이 끝날 때까지는 읽혀요', async () => {
		const { store, consume } = setup(wrapRedisMessage(signing, 'pending:g1', { a: 1 }));
		vi.advanceTimersByTime(120_000);
		await expect(consume('pending:g1')).resolves.toEqual({ a: 1 });
		expect(store.deleteCacheValue).toHaveBeenCalledWith('pending:g1');
	});

	it('다른 서버의 키로 옮긴 값과 오래된 값은 거절하고 이유를 남겨요', async () => {
		const { logger, consume } = setup(wrapRedisMessage(signing, 'pending:g1', { a: 1 }));
		await expect(consume('pending:g2')).resolves.toBeNull();
		expect(logger.warn).toHaveBeenLastCalledWith(expect.stringContaining('(channel)'));
		vi.advanceTimersByTime(180_001);
		await expect(consume('pending:g1')).resolves.toBeNull();
		expect(logger.warn).toHaveBeenLastCalledWith(expect.stringContaining('(expired)'));
	});
});
