import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryCache } from './cache.ts';
import { CrawlError } from './errors.ts';
import { ProxyUnavailableError } from './proxyPool.ts';
import { breaker, serveCached } from './serveCached.ts';

describe('serveCached', () => {
	afterEach(() => {
		vi.useRealTimers();
		memoryCache.clear();
	});

	it('TTL 동안은 저장한 값을 돌려주고 지나면 다시 읽어요', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const fetchFresh = vi.fn(async () => ['a']);
		const options = { key: 'ttl', ttlSeconds: 60, provider: 'p-ttl', fetchFresh };
		await serveCached(options);
		await serveCached(options);
		expect(fetchFresh).toHaveBeenCalledTimes(1);
		vi.setSystemTime(Date.now() + 61_000);
		await serveCached(options);
		expect(fetchFresh).toHaveBeenCalledTimes(2);
	});

	it('같은 키로 동시에 온 요청은 한 번만 읽어요', async () => {
		const fetchFresh = vi.fn(async () => 'v');
		const options = { key: 'dedup', ttlSeconds: 60, provider: 'p-dedup', fetchFresh };
		await Promise.all([serveCached(options), serveCached(options)]);
		expect(fetchFresh).toHaveBeenCalledTimes(1);
	});

	it('나갈 경로가 모두 막히면 503이고 회로에는 세지 않아요', async () => {
		const fetchFresh = async () => {
			throw new ProxyUnavailableError('chapters', 'all routes cooling down');
		};
		for (let i = 0; i < 6; i++) {
			await expect(serveCached({ key: `blocked-${i}`, ttlSeconds: 60, provider: 'p-blocked', fetchFresh })).rejects.toMatchObject({
				status: 503,
				code: 'upstream_blocked'
			});
		}
		expect(breaker.snapshot()['p-blocked']).toBeUndefined();
	});

	it('통신 실패가 5번 이어지면 회로를 열고, 정해 둔 실패는 세지 않아요', async () => {
		const failing = async () => {
			throw new Error('boom');
		};
		for (let i = 0; i < 5; i++) {
			await expect(serveCached({ key: `fail-${i}`, ttlSeconds: 60, provider: 'p-fail', fetchFresh: failing })).rejects.toMatchObject({
				status: 502
			});
		}
		await expect(serveCached({ key: 'open', ttlSeconds: 60, provider: 'p-fail', fetchFresh: failing })).rejects.toMatchObject({
			code: 'provider_circuit_open'
		});

		const known = async () => {
			throw new CrawlError(429, 'flight_rate_limited', 'x');
		};
		for (let i = 0; i < 6; i++) {
			await expect(serveCached({ key: `known-${i}`, ttlSeconds: 60, provider: 'p-known', fetchFresh: known })).rejects.toMatchObject({
				status: 429
			});
		}
		expect(breaker.snapshot()['p-known']).toBeUndefined();
	});
});
