import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotifierRedis } from './redis.ts';

describe('NotifierRedis memory fallback (REDIS_URL 없이 동작하는 단일 인스턴스 경로)', () => {
	afterEach(async () => {
		await new NotifierRedis().disconnect();
		vi.useRealTimers();
	});

	async function memoryOnly(): Promise<NotifierRedis> {
		const redis = new NotifierRedis();
		await redis.connect(undefined);
		return redis;
	}

	it('stays unconnected without a url', async () => {
		const redis = await memoryOnly();
		expect(redis.getClient()).toBeNull();
	});

	it('round-trips values and honors ttl expiry in memory', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_700_000_000_000);
		const redis = await memoryOnly();
		await redis.set('key', 'value', 60);
		expect(await redis.get('key')).toBe('value');

		vi.advanceTimersByTime(61_000);
		expect(await redis.get('key')).toBeNull();
	});

	it('deletes keys from the memory store', async () => {
		const redis = await memoryOnly();
		await redis.set('key', 'value', 60);
		await redis.del('key');
		expect(await redis.get('key')).toBeNull();
	});

	it('counts with ttl in memory and keeps the original deadline while counting', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_700_000_000_000);
		const redis = await memoryOnly();
		expect(await redis.incrWithTtl('counter', 60)).toBe(1);
		expect(await redis.incrWithTtl('counter', 60)).toBe(2);

		vi.advanceTimersByTime(59_000);
		expect(await redis.incrWithTtl('counter', 60)).toBe(3);
		vi.advanceTimersByTime(2_000);
		expect(await redis.incrWithTtl('counter', 60)).toBe(1);
	});

	it('serializes the lock in memory mode and expires it by ttl', async () => {
		vi.useFakeTimers();
		const redis = await memoryOnly();
		const token = await redis.acquireLock('lock', 25);
		expect(token).toBeTruthy();
		expect(await redis.acquireLock('lock', 25)).toBeNull();
		vi.advanceTimersByTime(25_001);
		expect(await redis.acquireLock('lock', 25)).toBeTruthy();
	});

	it('releases only with the owning token', async () => {
		const redis = await memoryOnly();
		const token = await redis.acquireLock('lock', 25);
		await redis.releaseLock('lock', 'not-the-token');
		expect(await redis.acquireLock('lock', 25)).toBeNull();
		await redis.releaseLock('lock', token!);
		expect(await redis.acquireLock('lock', 25)).toBeTruthy();
	});

	it('extends only an unexpired lock held by the owning token', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_700_000_000_000);
		const redis = await memoryOnly();
		const token = await redis.acquireLock('lock', 10);
		expect(token).toBeTruthy();

		expect(await redis.extendLock('lock', 'wrong-token', 30)).toBe(false);
		expect(await redis.extendLock('missing-lock', token!, 30)).toBe(false);

		vi.advanceTimersByTime(5_000);
		expect(await redis.extendLock('lock', token!, 30)).toBe(true);

		vi.advanceTimersByTime(20_000);
		expect(await redis.acquireLock('lock', 10)).toBeNull();

		vi.advanceTimersByTime(10_001);
		expect(await redis.extendLock('lock', token!, 30)).toBe(false);
		expect(await redis.acquireLock('lock', 10)).toBeTruthy();
	});

	it('isolates fallback memory per NotifierRedis instance', async () => {
		const first = await memoryOnly();
		const second = await memoryOnly();
		await first.set('key', 'first-value', 60);
		expect(await second.get('key')).toBeNull();
		await first.disconnect();
		expect(await first.get('key')).toBeNull();
	});
});
