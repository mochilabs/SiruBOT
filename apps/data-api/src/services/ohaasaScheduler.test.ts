import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharedCache } from '../utils/cache.ts';
import * as crawler from '../providers/crawlerClient.ts';
import { refreshOnce } from './ohaasaScheduler.ts';

describe('ohaasaScheduler refreshOnce', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('failClosedWhenConfigured 옵션으로 락을 요청하고 실패 시 번역을 실행하지 않아요', async () => {
		vi.spyOn(crawler, 'fetchOhaasaRaw').mockResolvedValue({
			date: '2027/01/01',
			source: 'ohaasa',
			translated: false,
			horoscopes: []
		});
		const acquireLock = vi.spyOn(sharedCache, 'acquireLock').mockResolvedValue(false);
		const setCache = vi.spyOn(sharedCache, 'set').mockResolvedValue(undefined);
		const provider = {
			available: true,
			name: 'mock',
			model: 'm',
			chatCompletion: vi.fn()
		};

		const result = await refreshOnce(provider as never);

		expect(acquireLock).toHaveBeenCalledWith('ohaasa:ko:20270101:lock', 90, { failClosedWhenConfigured: true });
		expect(provider.chatCompletion).not.toHaveBeenCalled();
		expect(setCache).not.toHaveBeenCalled();
		expect(result.translated).toBe(false);
	});
});
