import { readdirSync } from 'node:fs';
import { parse } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	fetch: vi.fn()
}));

const logger = { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() };
const deps = { logger, getApplication: () => ({ emojis: { fetch: mocks.fetch } }) as never };

import { AppEmojiManager } from './appEmojiManager.ts';

describe('AppEmojiManager 재동기화 타이머', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mocks.fetch.mockReset();
		mocks.fetch.mockRejectedValue(new Error('api down'));
	});

	afterEach(() => vi.useRealTimers());

	it('조회에 실패한 비업로드 샤드는 30초 뒤 재동기화를 예약해요', async () => {
		const manager = new AppEmojiManager(deps);
		await manager.sync(false);
		expect(vi.getTimerCount()).toBe(1);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(mocks.fetch).toHaveBeenCalledTimes(2);
		await manager.stop();
	});

	it('stop()은 예약된 재동기화를 해제하고 이후 예약도 만들지 않아요', async () => {
		const manager = new AppEmojiManager(deps);
		await manager.sync(false);
		expect(vi.getTimerCount()).toBe(1);

		await manager.stop();
		expect(vi.getTimerCount()).toBe(0);
		mocks.fetch.mockClear();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(mocks.fetch).not.toHaveBeenCalled();

		await manager.sync(false);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('AppEmojiManager 업로드', () => {
	beforeEach(() => {
		mocks.fetch.mockReset();
	});

	it('올리는 중에는 다른 업로드를 거절하고, 끝나면 다시 받아요', async () => {
		let fail = (_error: Error) => {};
		mocks.fetch.mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)));
		mocks.fetch.mockRejectedValue(new Error('api down'));
		const manager = new AppEmojiManager(deps);
		const first = manager.sync(true);
		await expect(manager.forceReupload()).rejects.toMatchObject({ kind: 'conflict' });
		await vi.waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(1));
		fail(new Error('api down'));
		expect(await first).toBeNull();
		expect(await manager.sync(true)).toBeNull();
		expect(mocks.fetch).toHaveBeenCalledTimes(2);
	});

	it('움직이는 GIF도 함께 올려요', async () => {
		const missing = ['loading', 'loading_blue'];
		const all = readdirSync(new URL('../../../../resources/emoji_replacement/', import.meta.url)).map((file) => parse(file).name);
		mocks.fetch.mockResolvedValue(new Map(all.filter((name) => !missing.includes(name)).map((name) => [name, { name, id: '1' }])));
		const create = vi.fn(async ({ name }: { name: string; attachment: Buffer }) => ({ name, id: '2' }));
		const application = { emojis: { fetch: mocks.fetch, create } } as never;
		const manager = new AppEmojiManager({ logger, getApplication: () => application } as never);
		expect(await manager.sync(true)).toEqual({ created: 2, failed: 0 });
		expect(create.mock.calls.map(([{ name, attachment }]) => [name, attachment.subarray(0, 3).toString()])).toEqual(
			missing.map((name) => [name, 'GIF'])
		);
	});

	it('이미 올린 이름을 빼고 남은 그림 수를 세요', async () => {
		const manager = new AppEmojiManager(deps);
		const all = (await manager.countMissing([]))!;
		expect(all).toBeGreaterThan(1);
		expect(await manager.countMissing(['tools', 'error', 'not_a_file'])).toBe(all - 2);
	});
});
