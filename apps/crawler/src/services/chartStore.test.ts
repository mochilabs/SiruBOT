import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChartSource } from '../sources/types.ts';
import { ChartStore, MAX_AGE_MS } from './chartStore.ts';

const entries = (count: number) => Array.from({ length: count }, (_, index) => ({ rank: index + 1, title: `곡${index}`, artist: '가수' }));
const logger = { info: vi.fn(), warn: vi.fn() };

function setup(fetch: ChartSource['fetch']) {
	let now = 1_000;
	const source: ChartSource = { id: 'melon', fetch };
	const store = new ChartStore({ sources: [source], fetchHtml: vi.fn(), logger, refreshMs: 60 * 60_000, now: () => now });
	return { store, source, advance: (ms: number) => (now += ms) };
}

describe('ChartStore', () => {
	afterEach(() => vi.useRealTimers());

	it('읽기에 실패하면 마지막 차트를 유지하고 하루가 지나면 내려요', async () => {
		const fetch = vi.fn().mockResolvedValueOnce(entries(100)).mockRejectedValue(new Error('HTTP 503'));
		const { store, source, advance } = setup(fetch);
		await store.refresh(source);
		await expect(store.refresh(source)).resolves.toBe(false);
		expect(store.get('melon')?.entries).toHaveLength(100);
		advance(MAX_AGE_MS + 1);
		expect(store.get('melon')).toBeNull();
	});

	it('곡이 많이 빠진 결과는 저장하지 않아요', async () => {
		const { store, source } = setup(async () => entries(50));
		await expect(store.refresh(source)).resolves.toBe(false);
		expect(store.get('melon')).toBeNull();
	});

	it('실패하면 10분 뒤, 성공하면 정한 간격 뒤에 다시 읽고 멈추면 읽지 않아요', async () => {
		vi.useFakeTimers();
		const fetch = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(entries(100));
		const { store } = setup(fetch);
		store.start();
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(59 * 60_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		store.stop();
		await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
		expect(fetch).toHaveBeenCalledTimes(2);
	});
});
