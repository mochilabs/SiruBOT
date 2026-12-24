import { breaker } from '../utils/breaker.ts';
import { sharedCache } from '../utils/cache.ts';
import { deduped } from '../utils/dedup.ts';
import { metrics } from '../utils/metrics.ts';
import { ProxyUnavailableError } from '../utils/proxyPool.ts';

export class DataApiError extends Error {
	public constructor(
		public readonly status: number,
		public readonly code: string,
		message: string,
		/** Overrides how long a 404 is remembered. */
		public readonly retryTtlSeconds?: number
	) {
		super(message);
		this.name = 'DataApiError';
	}
}

export async function serveCached<T>(options: {
	route: string;
	key: string;
	ttlSeconds: number | ((data: T) => number);
	/** Omit when the fetcher guards its own providers. */
	provider?: string;
	fetchFresh: () => Promise<T>;
	validate?: (data: T) => boolean;
	negativeTtlSeconds?: number;
	/** A cached value that fails this is fetched again. */
	accept?: (data: T) => boolean;
	refresh?: boolean;
}): Promise<{ data: T; cached: boolean }> {
	const { route, key, ttlSeconds, provider, fetchFresh, validate, negativeTtlSeconds, accept, refresh = false } = options;
	const missKey = `${key}:miss`;
	metrics.request(route);

	const cached = refresh ? null : await sharedCache.get(key);
	if (cached) {
		try {
			const data = JSON.parse(cached) as T;
			if (!accept || accept(data)) {
				metrics.hit(route);
				return { data, cached: true };
			}
		} catch {}
	}
	if (negativeTtlSeconds && !refresh) {
		const miss = await sharedCache.get(missKey);
		if (miss) {
			try {
				const { code, message } = JSON.parse(miss) as { code: string; message: string };
				metrics.hit(route);
				throw new DataApiError(404, code, message);
			} catch (error) {
				if (error instanceof DataApiError) throw error;
			}
		}
	}

	const data = await deduped(key, async () => {
		if (provider && !breaker.canAttempt(provider)) {
			throw new DataApiError(503, 'provider_circuit_open', '외부 서비스 일시 제한. 잠시 후 다시 시도해 주세요.');
		}
		const start = Date.now();
		try {
			const fresh = await fetchFresh();
			if (validate && !validate(fresh)) throw new Error('response validation failed');
			await sharedCache.set(key, JSON.stringify(fresh), typeof ttlSeconds === 'number' ? ttlSeconds : ttlSeconds(fresh));
			if (provider) breaker.recordSuccess(provider);
			metrics.upstream(route, Date.now() - start, true);
			return fresh;
		} catch (error) {
			metrics.upstream(route, Date.now() - start, false);
			if (error instanceof DataApiError && error.status === 404 && negativeTtlSeconds) {
				if (provider) breaker.recordSuccess(provider);
				await sharedCache.set(
					missKey,
					JSON.stringify({ code: error.code, message: error.message }),
					error.retryTtlSeconds ?? negativeTtlSeconds
				);
				throw error;
			}
			if (error instanceof ProxyUnavailableError) {
				throw new DataApiError(503, 'upstream_blocked', '외부 서비스 요청 제한. 잠시 후 다시 시도해 주세요.');
			}
			if (error instanceof DataApiError) throw error;
			if (
				error instanceof Error &&
				error.name !== 'Error' &&
				error.name !== 'TypeError' &&
				error.name !== 'AbortError' &&
				error.name !== 'TimeoutError'
			) {
				throw error;
			}
			if (provider) breaker.recordFailure(provider);
			// Omit upstream error details from response; fetch errors can contain request URLs.
			throw new DataApiError(502, 'upstream_failed', '외부 서비스 응답 실패. 잠시 후 다시 시도해 주세요.');
		}
	});
	return { data, cached: false };
}
