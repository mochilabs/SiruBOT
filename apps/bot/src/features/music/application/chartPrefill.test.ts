import { MUSIC_CHART_IDS } from '@sirubot/utils/charts';
import { describe, expect, it, vi } from 'vitest';
import { ChartPrefill } from './chartPrefill.ts';

const entry = (title: string) => ({ rank: 1, title, artist: '가수' });

function setup({ ready = true, missing = ['하나', '둘'] } = {}) {
	const locks = new Map<string, number>();
	const clock = { now: 0 };
	const store = {
		isReady: () => ready,
		claim: vi.fn(async (key: string, ttl: number) => {
			if ((locks.get(key) ?? 0) > clock.now) return false;
			locks.set(key, clock.now + ttl * 1000);
			return true;
		}),
		set: vi.fn(async (key: string, _value: string, ttl: number) => void locks.set(key, clock.now + ttl * 1000))
	};
	const left = missing.map(entry);
	const warm = vi.fn(async () => void left.shift());
	const fetchChart = vi.fn(async (id: string) => ({ id, fetchedAt: 1, entries: [entry('하나'), entry('둘')] }) as never);
	const create = () =>
		new ChartPrefill({
			store,
			tracks: { missingFrom: async () => left as never, warm },
			fetchChart,
			getNode: () => ({}) as never,
			logger: { warn: vi.fn() },
			now: () => clock.now
		});
	return { clock, warm, fetchChart, create };
}

describe('ChartPrefill', () => {
	it('봇 프로세스가 여러 개여도 1분에 한 곡만 찾아요', async () => {
		const { clock, warm, create } = setup();
		const [first, second] = [create(), create()];
		await first.tick();
		await second.tick();
		expect(warm).toHaveBeenCalledOnce();
		clock.now = 60_000;
		await second.tick();
		expect(warm).toHaveBeenCalledTimes(2);
	});

	it('다 찾았으면 쉬고, 차트는 한 시간에 한 번만 받아요', async () => {
		const { clock, warm, fetchChart, create } = setup({ missing: [] });
		const prefill = create();
		await prefill.tick();
		clock.now = 29 * 60_000;
		await prefill.tick();
		expect(warm).not.toHaveBeenCalled();
		clock.now = 31 * 60_000;
		await prefill.tick();
		expect(fetchChart).toHaveBeenCalledTimes(MUSIC_CHART_IDS.length);
	});

	it('검색이 실패하면 한 시간 동안 쉬어요', async () => {
		const { clock, warm, create } = setup();
		warm.mockRejectedValueOnce(new Error('blocked'));
		const prefill = create();
		await prefill.tick();
		clock.now = 59 * 60_000;
		await prefill.tick();
		expect(warm).toHaveBeenCalledOnce();
		clock.now = 61 * 60_000;
		await prefill.tick();
		expect(warm).toHaveBeenCalledTimes(2);
	});

	it('차트를 못 받았으면 다 찾은 것으로 보지 않고 다음 차례에 다시 받아요', async () => {
		const { clock, warm, fetchChart, create } = setup();
		fetchChart.mockRejectedValue(new Error('down'));
		const prefill = create();
		await prefill.tick();
		expect(warm).not.toHaveBeenCalled();
		fetchChart.mockImplementation(async (id: string) => ({ id, fetchedAt: 1, entries: [entry('하나')] }) as never);
		clock.now = 60_000;
		await prefill.tick();
		expect(warm).toHaveBeenCalledOnce();
	});

	it('Redis가 없으면 찾지 않아요', async () => {
		const { warm, create } = setup({ ready: false });
		await create().tick();
		expect(warm).not.toHaveBeenCalled();
	});
});
