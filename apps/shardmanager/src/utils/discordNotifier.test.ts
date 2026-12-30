import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOARD_DEBOUNCE_MS, DiscordNotifier, LOST_ALERT_DELAY_MS, RELEASED_ALERT_DELAY_MS, formatShards } from './discordNotifier.ts';

const WEBHOOK_URL = 'https://discord.test/api/webhooks/1/token?thread_id=9';

interface SentRequest {
	method: string;
	url: string;
	title: string;
	description: string;
}

describe('formatShards', () => {
	it('collapses consecutive shard IDs into ranges', () => {
		expect(formatShards([5, 0, 2, 1])).toBe('0-2, 5');
		expect(formatShards([3])).toBe('3');
	});
});

describe('DiscordNotifier', () => {
	let requests: SentRequest[];
	let respond: () => Response;

	const posts = () => requests.filter(({ method }) => method === 'POST').map(({ title }) => title);
	const alerts = () => posts().filter((title) => /^(🔴|✅)/u.test(title));
	const flushBoard = () => vi.advanceTimersByTimeAsync(BOARD_DEBOUNCE_MS);

	beforeEach(() => {
		vi.useFakeTimers();
		requests = [];
		respond = () => Response.json({ id: `m${requests.length}` });
		vi.stubGlobal('fetch', async (url: URL, init: { method: string; body: string }) => {
			const [embed] = JSON.parse(init.body).embeds;
			requests.push({ method: init.method, url: String(url), title: embed.title, description: embed.description });
			return respond();
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	async function startWithReadyBot(shardIds = [0, 1]) {
		const notifier = new DiscordNotifier(WEBHOOK_URL);
		notifier.managerStarted(shardIds.length);
		notifier.shardConnected('ws-1', shardIds, 'host-a');
		notifier.shardReady('ws-1', shardIds);
		await flushBoard();
		return notifier;
	}

	it('keeps one board message and edits it while shards come up', async () => {
		const notifier = new DiscordNotifier(WEBHOOK_URL);
		notifier.managerStarted(2);
		await flushBoard();
		notifier.shardConnected('ws-1', [0, 1], 'host-a');
		await flushBoard();
		notifier.shardReady('ws-1', [0]);
		notifier.shardReady('ws-1', [1]);
		await flushBoard();

		expect(requests.map(({ method, title }) => `${method} ${title}`)).toEqual([
			'POST 🟡 샤드 0/2 준비됨',
			'PATCH 🟡 샤드 0/2 준비됨',
			'PATCH 🟢 샤드 2/2 준비됨'
		]);
		expect(requests[0]!.url).toBe('https://discord.test/api/webhooks/1/token?thread_id=9&wait=true');
		expect(requests[2]!.url).toBe('https://discord.test/api/webhooks/1/token/messages/m1?thread_id=9');
		expect(requests[2]!.description).toContain('✅ 샤드 0-1 · `host-a`');
	});

	it('posts a new board when the old message can no longer be edited', async () => {
		const notifier = await startWithReadyBot();
		respond = () => (requests.at(-1)!.method === 'PATCH' ? new Response(null, { status: 404 }) : Response.json({ id: 'new' }));
		notifier.shardReady('ws-1', [0]);
		await flushBoard();
		expect(requests.map(({ method }) => method)).toEqual(['POST', 'PATCH', 'POST']);
	});

	it('stays quiet when a dropped bot comes back in time', async () => {
		const notifier = await startWithReadyBot();
		notifier.shardDisconnected('ws-1', [0, 1], 'host-a');
		await vi.advanceTimersByTimeAsync(LOST_ALERT_DELAY_MS - 1);
		notifier.shardConnected('ws-2', [0, 1], 'host-a', true);
		await vi.advanceTimersByTimeAsync(RELEASED_ALERT_DELAY_MS);

		expect(alerts()).toEqual([]);
		expect(requests.at(-1)!.title).toBe('🟢 샤드 2/2 준비됨');
	});

	it('alerts once for a lost bot and reports the recovery once every shard is ready', async () => {
		const notifier = await startWithReadyBot();
		notifier.shardDisconnected('ws-1', [0, 1], 'host-a');
		await vi.advanceTimersByTimeAsync(LOST_ALERT_DELAY_MS);
		expect(alerts()).toEqual(['🔴 샤드 0-1 연결 끊김']);

		notifier.shardConnected('ws-2', [0, 1], 'host-b');
		notifier.shardReady('ws-2', [0]);
		notifier.shardDisconnected('ws-2', [0, 1], 'host-b');
		notifier.shardConnected('ws-3', [0, 1], 'host-c');
		notifier.shardReady('ws-3', [0]);
		expect(alerts()).toHaveLength(1);
		notifier.shardReady('ws-3', [1]);
		await vi.advanceTimersByTimeAsync(RELEASED_ALERT_DELAY_MS);
		expect(alerts()).toEqual(['🔴 샤드 0-1 연결 끊김', '✅ 복구: 샤드 0-1 연결 끊김']);
	});

	it('gives a clean shutdown the time of a deploy before alerting', async () => {
		const notifier = await startWithReadyBot();
		notifier.shardDisconnected('ws-1', [0, 1], 'host-a', true);
		await vi.advanceTimersByTimeAsync(RELEASED_ALERT_DELAY_MS - 1);
		expect(alerts()).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		expect(alerts()).toEqual(['🔴 샤드 0-1 비어 있음']);
	});

	it('alerts at once on a heartbeat timeout', async () => {
		const notifier = await startWithReadyBot();
		notifier.shardHeartbeatTimeout('ws-1', [0, 1], 'host-a');
		await flushBoard();
		expect(alerts()).toEqual(['🔴 샤드 0-1 응답 없음']);
		expect(requests.at(-1)!.description).toContain('⚪ 봇을 기다리는 샤드 0-1');
	});

	it('does not count a shard twice when it moves to a new socket before the old one closes', async () => {
		const notifier = await startWithReadyBot();
		notifier.shardConnected('ws-2', [0, 1], 'host-a', true);
		await flushBoard();
		expect(requests.at(-1)!.title).toBe('🟢 샤드 2/2 준비됨');
	});

	it('marks the board as stopped and ignores the sockets it closes itself', async () => {
		const notifier = await startWithReadyBot();
		await notifier.managerStopped();
		notifier.shardDisconnected('ws-1', [0, 1], 'host-a');
		await vi.advanceTimersByTimeAsync(RELEASED_ALERT_DELAY_MS);

		expect(requests.map(({ method, title }) => `${method} ${title}`)).toEqual(['POST 🟢 샤드 2/2 준비됨', 'PATCH ⏹️ 샤드 매니저 종료']);
	});

	it('does not hold up a shutdown when Discord does not answer', async () => {
		const notifier = await startWithReadyBot();
		vi.stubGlobal('fetch', () => new Promise(() => {}));
		const stopped = vi.fn();
		void notifier.managerStopped().then(stopped);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(stopped).toHaveBeenCalled();
	});

	it('retries once when rate limited', async () => {
		const notifier = new DiscordNotifier(WEBHOOK_URL);
		respond = () => (requests.length === 1 ? new Response(null, { status: 429, headers: { 'retry-after': '0' } }) : Response.json({ id: 'm' }));
		notifier.managerStarted(1);
		await flushBoard();
		vi.useRealTimers();
		await vi.waitFor(() => expect(requests).toHaveLength(2));
	});

	it('sends nothing without a webhook URL', async () => {
		const notifier = new DiscordNotifier();
		notifier.managerStarted(1);
		notifier.shardHeartbeatTimeout('ws-1', [0]);
		await vi.advanceTimersByTimeAsync(RELEASED_ALERT_DELAY_MS);
		await notifier.managerStopped();
		expect(requests).toEqual([]);
	});
});
