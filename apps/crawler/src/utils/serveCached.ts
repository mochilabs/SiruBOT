import { CircuitBreaker, deduped } from '@sirubot/app-kit';
import { memoryCache } from './cache.ts';
import { CrawlError } from './errors.ts';
import { getLogger } from './logger.ts';
import { ProxyUnavailableError } from './proxyPool.ts';

export const breaker = new CircuitBreaker(5, 60_000, getLogger('breaker'));

const NETWORK_ERROR_NAMES = new Set(['Error', 'TypeError', 'AbortError', 'TimeoutError']);

export async function serveCached<T>(options: {
	key: string;
	ttlSeconds: number | ((data: T) => number);
	provider: string;
	fetchFresh: () => Promise<T>;
}): Promise<T> {
	const { key, ttlSeconds, provider, fetchFresh } = options;
	const cached = memoryCache.get<T>(key);
	if (cached !== undefined) return cached;

	return deduped(key, async () => {
		if (!breaker.canAttempt(provider)) {
			throw new CrawlError(503, 'provider_circuit_open', '외부 서비스 일시 제한. 잠시 후 다시 시도해 주세요.');
		}
		try {
			const fresh = await fetchFresh();
			memoryCache.set(key, fresh, typeof ttlSeconds === 'number' ? ttlSeconds : ttlSeconds(fresh));
			breaker.recordSuccess(provider);
			return fresh;
		} catch (error) {
			if (error instanceof ProxyUnavailableError) {
				throw new CrawlError(503, 'upstream_blocked', '외부 서비스 요청 제한. 잠시 후 다시 시도해 주세요.');
			}
			if (error instanceof CrawlError) throw error;
			if (error instanceof Error && !NETWORK_ERROR_NAMES.has(error.name)) throw error;
			breaker.recordFailure(provider);
			// Omit upstream error details from response; fetch errors can contain request URLs.
			throw new CrawlError(502, 'upstream_failed', '외부 서비스 응답 실패. 잠시 후 다시 시도해 주세요.');
		}
	});
}
