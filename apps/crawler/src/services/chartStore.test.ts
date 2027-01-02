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
		await store.start();
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(59 * 60_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		store.stop();
		await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('저장한 차트를 바로 내주고, 갱신할 때가 된 뒤에만 사이트를 읽어 다시 저장해요', async () => {
		vi.useFakeTimers();
		const fetch = vi.fn().mockResolvedValue(entries(100));
		const db = { load: async () => [{ id: 'melon' as const, fetchedAt: 1_000, entries: entries(95) }], save: vi.fn(async () => undefined) };
		const store = new ChartStore({ sources: [{ id: 'melon', fetch }], fetchHtml: vi.fn(), logger, refreshMs: 60_000, now: () => 31_000, db });
		await store.start();
		expect(store.get('melon')?.entries).toHaveLength(95);
		await vi.advanceTimersByTimeAsync(29_000);
		expect(fetch).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(store.get('melon')?.entries).toHaveLength(100);
		expect(db.save).toHaveBeenCalledOnce();
		store.stop();
	});

	it('DB가 꺼져 있어도 차트를 읽어요', async () => {
		vi.useFakeTimers();
		const down = async () => Promise.reject(new Error('db down'));
		const source: ChartSource = { id: 'melon', fetch: async () => entries(100) };
		const store = new ChartStore({ sources: [source], fetchHtml: vi.fn(), logger, refreshMs: 60_000, db: { load: down, save: down } });
		await store.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(store.get('melon')?.entries).toHaveLength(100);
		store.stop();
	});
});
