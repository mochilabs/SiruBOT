import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	upsert: vi.fn(),
	findUnique: vi.fn(),
	updateMany: vi.fn(),
	logger: { error: vi.fn(), warn: vi.fn() }
}));

const deps = {
	db: {
		channelChatHistory: {
			upsert: mocks.upsert,
			findUnique: mocks.findUnique,
			updateMany: mocks.updateMany,
			update: vi.fn(),
			delete: vi.fn(),
			deleteMany: vi.fn()
		}
	} as never,
	logger: { ...mocks.logger, info: vi.fn(), debug: vi.fn() },
	getContextTokenBudget: () => 60_000
};

import { ChannelHistoryStore } from './historyStore.ts';

const user = (content: string, messageId: string) => ({ role: 'user' as const, content, messageId, author: '유저' });

describe('ChannelHistoryStore 수명주기', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.upsert.mockResolvedValue({});
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('stop()은 디바운스 중인 기록을 기다리지 않고 지금 써요', async () => {
		const store = new ChannelHistoryStore(deps);
		store.setChannelGuild('c1', 'g1');
		store.pushChannelHistory('c1', user('안녕', 'm1'));
		store.pushChannelHistory('c2', user('반가워', 'm2'));
		expect(mocks.upsert).not.toHaveBeenCalled();

		await store.stop();

		expect(mocks.upsert).toHaveBeenCalledTimes(2);
		expect(mocks.upsert).toHaveBeenCalledWith(
			expect.objectContaining({ where: { channelId: 'c1' }, create: expect.objectContaining({ channelId: 'c1', guildId: 'g1' }) })
		);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(mocks.upsert).toHaveBeenCalledTimes(2);
	});

	it('stop() 뒤에는 새 저장을 예약하지도 쓰지도 않아요', async () => {
		const store = new ChannelHistoryStore(deps);
		store.pushChannelHistory('c1', user('안녕', 'm1'));
		await store.stop();
		mocks.upsert.mockClear();

		store.pushChannelHistory('c1', user('또', 'm2'));
		await vi.advanceTimersByTimeAsync(5_000);
		expect(mocks.upsert).not.toHaveBeenCalled();
		await store.stop();
		expect(mocks.upsert).not.toHaveBeenCalled();
	});

	it('stop()은 이미 진행 중인 기록이 끝날 때까지 기다려요', async () => {
		const store = new ChannelHistoryStore(deps);
		let finish!: () => void;
		mocks.upsert.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
		store.pushChannelHistory('c1', user('안녕', 'm1'));
		await vi.advanceTimersByTimeAsync(500);
		expect(mocks.upsert).toHaveBeenCalledTimes(1);

		let stopped = false;
		const stopping = store.stop().then(() => (stopped = true));
		await vi.advanceTimersByTimeAsync(0);
		expect(stopped).toBe(false);
		finish();
		await stopping;
		expect(stopped).toBe(true);
	});

	it('예약된 저장이 없으면 stop()은 아무것도 쓰지 않아요', async () => {
		const store = new ChannelHistoryStore(deps);
		await store.stop();
		expect(mocks.upsert).not.toHaveBeenCalled();
	});
});

describe('ChannelHistoryStore 삭제와 복호 실패', () => {
	const row = { channelId: 'c1', guildId: 'g1', messages: { messages: [], summary: null, pending: [] }, updatedAt: new Date(1_000) };

	beforeEach(() => {
		vi.resetAllMocks();
		mocks.upsert.mockResolvedValue({});
	});

	it('답변하는 사이 대시보드에서 지운 기록을 되살리지 않아요', async () => {
		mocks.findUnique.mockResolvedValueOnce(row).mockResolvedValue(null);
		mocks.updateMany.mockResolvedValue({ count: 0 });
		const store = new ChannelHistoryStore(deps);
		await store.loadChannelHistory('c1');
		store.pushChannelHistory('c1', user('안녕', 'm1'));
		await store.stop();

		expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { channelId: 'c1', updatedAt: row.updatedAt } }));
		expect(mocks.upsert).not.toHaveBeenCalled();
		expect(store.getStoredHistoryState('c1')).toBeUndefined();
	});

	it('이어지는 저장은 방금 쓴 updatedAt을 기준으로 써요', async () => {
		mocks.findUnique.mockResolvedValue(row);
		mocks.updateMany.mockResolvedValue({ count: 1 });
		const store = new ChannelHistoryStore(deps);
		await store.loadChannelHistory('c1');
		store.pushChannelHistory('c1', user('하나', 'm1'));
		await store.flushChannelHistoryPersist();
		store.pushChannelHistory('c1', user('둘', 'm2'));
		await store.flushChannelHistoryPersist();
		const [first, second] = mocks.updateMany.mock.calls.map(([args]) => args);
		expect(second.where.updatedAt).toEqual(first.data.updatedAt);
	});

	it('복호하지 못한 기록은 덮어쓰지 않아요', async () => {
		mocks.findUnique.mockResolvedValue({ ...row, messages: { $sealed: 'broken' } });
		vi.stubEnv('DATA_ENCRYPTION_KEY', 'current-key');
		const store = new ChannelHistoryStore(deps);
		await store.loadChannelHistory('c1');
		store.pushChannelHistory('c1', user('안녕', 'm1'));
		await store.stop();
		expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('복호하지 못해'));
		expect(mocks.updateMany).not.toHaveBeenCalled();
		expect(mocks.upsert).not.toHaveBeenCalled();
		vi.unstubAllEnvs();
	});
});
