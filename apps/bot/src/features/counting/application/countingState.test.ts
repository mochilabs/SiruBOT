import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	getCacheHashFields: vi.fn(),
	setCacheHashFields: vi.fn(),
	deleteCacheValue: vi.fn()
}));

const deps = {
	getRedisStore: () => ({
		getCacheHashFields: mocks.getCacheHashFields,
		setCacheHashFields: mocks.setCacheHashFields,
		deleteCacheValue: mocks.deleteCacheValue
	})
};

import { CountingStateStore, countingStateKey } from './countingState.ts';

const flushTick = () => new Promise<void>((resolve) => setImmediate(resolve));

let owner: CountingStateStore;

beforeEach(async () => {
	await flushTick();
	vi.resetAllMocks();
	owner = new CountingStateStore(deps);
	mocks.getCacheHashFields.mockResolvedValue({});
	mocks.setCacheHashFields.mockResolvedValue(undefined);
	mocks.deleteCacheValue.mockResolvedValue(undefined);
});

describe('countingState write-behind', () => {
	it('Redis 쓰기를 기다리지 않고 즉시 반환하고 마지막 상태만 flush해요', async () => {
		owner.save('wb-basic', { current: 1, lastUserId: 'u1', best: 1 });
		owner.save('wb-basic', { current: 2, lastUserId: 'u2', best: 2 });

		expect(mocks.setCacheHashFields).not.toHaveBeenCalled();
		expect(await owner.load('wb-basic')).toEqual({ current: 2, lastUserId: 'u2', best: 2 });

		await flushTick();
		expect(mocks.setCacheHashFields).toHaveBeenCalledTimes(1);
		expect(mocks.setCacheHashFields).toHaveBeenCalledWith(
			countingStateKey('wb-basic'),
			{
				current: '2',
				lastUserId: 'u2',
				best: '2'
			},
			30 * 24 * 60 * 60
		);
	});

	it('flush가 실패해도 다음 저장이 그대로 이어져요', async () => {
		mocks.setCacheHashFields.mockRejectedValueOnce(new Error('redis down'));

		owner.save('wb-flaky', { current: 1, lastUserId: 'u1', best: 1 });
		await flushTick();
		expect(mocks.setCacheHashFields).toHaveBeenCalledTimes(1);

		owner.save('wb-flaky', { current: 2, lastUserId: 'u2', best: 2 });
		await flushTick();
		expect(mocks.setCacheHashFields).toHaveBeenLastCalledWith(
			countingStateKey('wb-flaky'),
			{
				current: '2',
				lastUserId: 'u2',
				best: '2'
			},
			30 * 24 * 60 * 60
		);
	});

	it('초기화 뒤에 예약된 flush는 삭제된 상태를 되살리지 않아요', async () => {
		owner.save('wb-reset', { current: 1, lastUserId: 'u1', best: 1 });
		await owner.reset('wb-reset');

		await flushTick();
		expect(mocks.setCacheHashFields).not.toHaveBeenCalled();
		expect(mocks.deleteCacheValue).toHaveBeenCalledWith(countingStateKey('wb-reset'));
	});
});

describe('countingState load', () => {
	it('메모리에 없으면 Redis 필드로 복구해요', async () => {
		mocks.getCacheHashFields.mockResolvedValue({ current: '5', lastUserId: 'u-9', best: '7' });
		expect(await owner.load('load-restore')).toEqual({ current: 5, lastUserId: 'u-9', best: 7 });
	});

	it('Redis도 비어 있으면 기본값으로 시작해요', async () => {
		expect(await owner.load('load-default')).toEqual({ current: 0, lastUserId: null, best: 0 });
	});
});

describe('CountingStateStore 수명주기', () => {
	it('stop()은 예약된 flush를 microtask를 기다리지 않고 지금 보내요', async () => {
		const store = new CountingStateStore(deps);
		store.save('stop-flush', { current: 3, lastUserId: 'u3', best: 3 });
		expect(mocks.setCacheHashFields).not.toHaveBeenCalled();

		await store.stop();
		expect(mocks.setCacheHashFields).toHaveBeenCalledTimes(1);
		expect(mocks.setCacheHashFields).toHaveBeenCalledWith(
			countingStateKey('stop-flush'),
			{ current: '3', lastUserId: 'u3', best: '3' },
			30 * 24 * 60 * 60
		);

		await flushTick();
		expect(mocks.setCacheHashFields).toHaveBeenCalledTimes(1);
	});

	it('stop()은 진행 중인 Redis 쓰기가 끝날 때까지 기다려요', async () => {
		const store = new CountingStateStore(deps);
		let finish!: () => void;
		mocks.setCacheHashFields.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
		store.save('stop-inflight', { current: 1, lastUserId: 'u1', best: 1 });
		await Promise.resolve();
		expect(mocks.setCacheHashFields).toHaveBeenCalledTimes(1);

		let stopped = false;
		const stopping = store.stop().then(() => (stopped = true));
		await flushTick();
		expect(stopped).toBe(false);
		finish();
		await stopping;
		expect(stopped).toBe(true);
	});

	it('stop() 뒤의 저장은 메모리에만 남고 Redis로 보내지 않아요', async () => {
		const store = new CountingStateStore(deps);
		await store.stop();
		store.save('after-stop', { current: 1, lastUserId: 'u1', best: 1 });
		await flushTick();
		expect(mocks.setCacheHashFields).not.toHaveBeenCalled();
		expect(await store.load('after-stop')).toEqual({ current: 1, lastUserId: 'u1', best: 1 });
	});
});

describe('CountingStateStore 종료 처리', () => {
	const state = { current: 1, lastUserId: 'u1', best: 1 };

	it('Redis가 저장을 거절하면 상태를 버리지 않고 다시 보내요', async () => {
		vi.useFakeTimers();
		try {
			const store = new CountingStateStore(deps);
			mocks.setCacheHashFields.mockResolvedValueOnce(false);
			store.save('not-ready', state);
			await vi.advanceTimersByTimeAsync(5_000);
			expect(mocks.setCacheHashFields).toHaveBeenCalledTimes(2);
		} finally {
			vi.useRealTimers();
		}
	});

	it('stop()은 처리 중인 메시지를 기다려 그 저장까지 보내고, 새 메시지는 받지 않아요', async () => {
		const store = new CountingStateStore(deps);
		let release!: () => void;
		const gate = new Promise<void>((resolve) => (release = resolve));
		void store.enqueue('busy', async () => {
			await gate;
			store.save('busy', state);
		});
		let stopped = false;
		const stopping = store.stop().then(() => (stopped = true));
		await flushTick();
		expect(stopped).toBe(false);

		const late = vi.fn(async () => undefined);
		await store.enqueue('late', late);
		expect(late).not.toHaveBeenCalled();

		release();
		await stopping;
		expect(mocks.setCacheHashFields).toHaveBeenCalledWith(
			countingStateKey('busy'),
			expect.objectContaining({ current: '1' }),
			expect.any(Number)
		);
	});
});
