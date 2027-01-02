import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@sirubot/prisma';
import type { SocialEvent } from '@sirubot/utils';
import { ChzzkPoller } from './chzzkPoller.ts';
import type { NotifierRedis } from './redis.ts';

const CHANNEL_ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const STATE_KEY = `sirubot:social:chzzk:live:${CHANNEL_ID}`;

class FakeRedis {
	public store = new Map<string, string>();
	public acquireLock = vi.fn(async () => 'token');
	public extendLock = vi.fn(async () => true);
	public releaseLock = vi.fn(async () => undefined);
	public get = vi.fn(async (key: string) => this.store.get(key) ?? null);
	public set = vi.fn(async (key: string, value: string) => {
		this.store.set(key, value);
	});
	public del = vi.fn(async (key: string) => {
		this.store.delete(key);
	});
}

function liveResponse(isLive: boolean, liveId = 'live-9'): Response {
	return new Response(
		JSON.stringify({
			code: 200,
			content: isLive
				? {
						channelId: CHANNEL_ID,
						channelName: '시루',
						liveId,
						liveTitle: '첫방송',
						openLive: true,
						liveImageUrl: 'https://livecloud-thumb.example.net/thumbnail/image_{type}.jpg'
					}
				: { channelId: CHANNEL_ID, channelName: '시루', openLive: false }
		}),
		{ status: 200, headers: { 'Content-Type': 'application/json' } }
	);
}

function makePoller(options: {
	fetchFn: ReturnType<typeof vi.fn>;
	seed?: string;
	now?: () => number;
	subscriptions?: { sourcePlatformId: string; sourceName?: string | null }[];
	findMany?: ReturnType<typeof vi.fn>;
}) {
	const redis = new FakeRedis();
	if (options.seed) redis.store.set(STATE_KEY, options.seed);
	const db = {
		socialSubscription: {
			findMany: options.findMany ?? vi.fn(async () => options.subscriptions ?? [{ sourcePlatformId: CHANNEL_ID }])
		}
	} as unknown as PrismaClient;
	const dispatch = vi.fn(async () => {});
	const poller = new ChzzkPoller({
		redis: redis as unknown as NotifierRedis,
		getDb: () => db,
		dispatcher: { dispatch },
		fetchFn: options.fetchFn as never,
		now: options.now ?? (() => 1_700_000_000_000)
	});
	return { poller, redis, db, dispatch };
}

async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('ChzzkPoller transitions', () => {
	it('syncs state without notifying on first observation', async () => {
		const { poller, redis, dispatch } = makePoller({ fetchFn: vi.fn(async () => liveResponse(true)) });
		poller.start();
		await vi.waitFor(() => expect(redis.set).toHaveBeenCalled());
		poller.stop();
		expect(dispatch).not.toHaveBeenCalled();
		expect(JSON.parse(redis.store.get(STATE_KEY) ?? '{}')).toMatchObject({ isLive: true, liveId: 'live-9' });
	});

	it('dispatches a bang-on event on the offline to online transition', async () => {
		const seed = JSON.stringify({ isLive: false, liveId: null, lastPolledAt: 1_700_000_000_000 - 10 * 60 * 1000 });
		const { poller, dispatch } = makePoller({ fetchFn: vi.fn(async () => liveResponse(true)), seed });
		poller.start();
		await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
		poller.stop();
		const event = (dispatch.mock.calls[0] as unknown as [SocialEvent])[0];
		expect(event).toMatchObject({
			platform: 'chzzk',
			sourceId: CHANNEL_ID,
			contentId: 'live-9',
			title: '첫방송',
			url: 'https://chzzk.naver.com/live/live-9',
			thumbnail: 'https://livecloud-thumb.example.net/thumbnail/image_1080.jpg',
			author: '시루'
		});
	});

	it('falls back to the subscription name and channel url when live-status omits liveId and channelName (실측 형상)', async () => {
		const seed = JSON.stringify({ isLive: false, liveId: null, lastPolledAt: 1_700_000_000_000 - 10 * 60 * 1000 });
		const openOnly = () =>
			new Response(JSON.stringify({ code: 200, content: { channelId: CHANNEL_ID, status: 'OPEN', liveTitle: '야간 방송' } }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			});
		const { poller, dispatch } = makePoller({
			fetchFn: vi.fn(async () => openOnly()),
			seed,
			subscriptions: [{ sourcePlatformId: CHANNEL_ID, sourceName: '시룰루' }]
		});
		poller.start();
		await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
		poller.stop();
		const event = (dispatch.mock.calls[0] as unknown as [SocialEvent])[0];
		expect(event).toMatchObject({
			contentId: `${CHANNEL_ID}-1700000000000`,
			title: '야간 방송',
			url: `https://chzzk.naver.com/${CHANNEL_ID}`,
			thumbnail: null,
			author: '시룰루'
		});
	});

	it('fills the thumbnail from live-detail when live-status omits liveImageUrl (2026-10 실측)', async () => {
		const seed = JSON.stringify({ isLive: false, liveId: null, lastPolledAt: 1_700_000_000_000 - 10 * 60 * 1000 });
		const liveStatusOnly = () =>
			new Response(JSON.stringify({ code: 200, content: { channelId: CHANNEL_ID, status: 'OPEN', liveTitle: '야간 방송' } }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			});
		const liveDetail = () =>
			new Response(
				JSON.stringify({
					code: 200,
					content: { status: 'OPEN', liveImageUrl: 'https://livecloud-thumb.example.net/thumb/image_{type}.jpg' }
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			);
		const fetchFn = vi.fn(async (input: string) => (input.includes('live-detail') ? liveDetail() : liveStatusOnly()));
		const { poller, dispatch } = makePoller({ fetchFn, seed, subscriptions: [{ sourcePlatformId: CHANNEL_ID, sourceName: '시룰루' }] });
		poller.start();
		await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
		poller.stop();
		const event = (dispatch.mock.calls[0] as unknown as [SocialEvent])[0];
		expect(event.thumbnail).toBe('https://livecloud-thumb.example.net/thumb/image_1080.jpg');
	});

	it('keeps polling after a deleted channel returns 404', async () => {
		const seed = JSON.stringify({ isLive: false, liveId: null, lastPolledAt: 1_700_000_000_000 - 10 * 60 * 1000 });
		const notFound = new Response(JSON.stringify({ code: 404, message: '채널이 존재하지 않습니다.' }), { status: 404 });
		const fetchFn = vi.fn(async (input: string) => (input.includes('deleted') ? notFound : liveResponse(true)));
		const { poller, dispatch } = makePoller({
			fetchFn,
			seed,
			subscriptions: [{ sourcePlatformId: 'deleted-channel' }, { sourcePlatformId: CHANNEL_ID }]
		});
		poller.start();
		await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
		poller.stop();
	});

	it('keeps the live state and retries soon after a single 404', async () => {
		const now = 1_700_000_000_000;
		const seed = JSON.stringify({ isLive: true, liveId: 'live-9', lastPolledAt: now - 10 * 60 * 1000 });
		const { poller, redis } = makePoller({ fetchFn: vi.fn(async () => new Response('{}', { status: 404 })), seed });
		const failKey = `sirubot:social:chzzk:fail:${CHANNEL_ID}`;
		poller.start();
		await vi.waitFor(() => expect(redis.store.has(failKey)).toBe(true));
		poller.stop();
		expect(JSON.parse(redis.store.get(failKey) ?? '{}')).toMatchObject({ notFoundCount: 1, nextRetryAt: now + 60_000 });
		expect(redis.store.get(STATE_KEY)).toBe(seed);
	});

	it('dispatches a bang-on event on a fast re-broadcast when liveId changes while online', async () => {
		const seed = JSON.stringify({ isLive: true, liveId: 'live-8', lastPolledAt: 1_700_000_000_000 - 3 * 60 * 1000 });
		const { poller, dispatch, redis } = makePoller({ fetchFn: vi.fn(async () => liveResponse(true, 'live-9')), seed });
		poller.start();
		await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
		poller.stop();
		const event = (dispatch.mock.calls[0] as unknown as [SocialEvent])[0];
		expect(event.contentId).toBe('live-9');
		expect(JSON.parse(redis.store.get(STATE_KEY) ?? '{}')).toMatchObject({ isLive: true, liveId: 'live-9' });
	});

	it('does not re-notify when liveId is unchanged or missing while online', async () => {
		const seed = JSON.stringify({ isLive: true, liveId: 'live-9', lastPolledAt: 1_700_000_000_000 - 3 * 60 * 1000 });
		const same = makePoller({ fetchFn: vi.fn(async () => liveResponse(true, 'live-9')), seed });
		same.poller.start();
		await vi.waitFor(() => expect(same.redis.set).toHaveBeenCalled());
		same.poller.stop();
		expect(same.dispatch).not.toHaveBeenCalled();

		const noId = makePoller({
			fetchFn: vi.fn(
				async () =>
					new Response(JSON.stringify({ code: 200, content: { channelId: CHANNEL_ID, status: 'OPEN', liveTitle: '계속 방송중' } }), {
						status: 200,
						headers: { 'Content-Type': 'application/json' }
					})
			),
			seed
		});
		noId.poller.start();
		await vi.waitFor(() => expect(noId.redis.set).toHaveBeenCalled());
		noId.poller.stop();
		expect(noId.dispatch).not.toHaveBeenCalled();
	});

	it('applies a cooldown for 404 deleted channels and does not trip the breaker', async () => {
		let now = 1_700_000_000_000;
		const notFound = new Response(JSON.stringify({ code: 404, message: '채널이 존재하지 않습니다.' }), { status: 404 });
		const fetchFn = vi.fn(async () => notFound);
		const { poller, redis } = makePoller({
			fetchFn,
			now: () => now,
			subscriptions: [{ sourcePlatformId: 'dead-1' }, { sourcePlatformId: 'dead-2' }]
		});
		for (const id of ['dead-1', 'dead-2']) {
			redis.store.set(`sirubot:social:chzzk:fail:${id}`, JSON.stringify({ count: 2, notFoundCount: 2, nextRetryAt: now }));
		}

		poller.start();
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
		poller.stop();
		expect(JSON.parse(redis.store.get('sirubot:social:chzzk:live:dead-1') ?? '{}')).toMatchObject({
			isLive: false,
			liveId: null,
			lastPolledAt: now
		});
		expect(redis.store.has('sirubot:social:chzzk:fail:dead-1')).toBe(true);

		// Within the 6-hour 404 cooldown, subsequent ticks do not hammer the deleted channels.
		now += 10 * 60 * 1000;
		poller.start();
		await settle();
		poller.stop();
		expect(fetchFn).toHaveBeenCalledTimes(2);

		// After cooldown expires, polling resumes (breaker never tripped).
		for (let round = 1; round <= 5; round++) {
			now += 7 * 60 * 60 * 1000;
			poller.start();
			await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2 + round * 2));
			poller.stop();
		}
	});

	it('does not notify on the online to offline transition', async () => {
		const seed = JSON.stringify({ isLive: true, liveId: 'live-9', lastPolledAt: 1_700_000_000_000 - 3 * 60 * 1000 });
		const { poller, redis, dispatch } = makePoller({ fetchFn: vi.fn(async () => liveResponse(false)), seed });
		poller.start();
		await vi.waitFor(() => expect(JSON.parse(redis.store.get(STATE_KEY) ?? '{}').isLive).toBe(false));
		poller.stop();
		expect(dispatch).not.toHaveBeenCalled();
	});

	it('skips channels polled recently according to the adaptive interval', async () => {
		const seed = JSON.stringify({ isLive: false, liveId: null, lastPolledAt: 1_700_000_000_000 - 60 * 1000 });
		const fetchFn = vi.fn(async () => liveResponse(true));
		const { poller } = makePoller({ fetchFn, seed });
		poller.start();
		await settle();
		poller.stop();
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('backs off a single failing channel without tripping the global circuit breaker', async () => {
		let now = 1_700_000_000_000;
		const fetchFn = vi.fn(async (input: string) => {
			if (input.includes('broken')) throw new Error('boom');
			return liveResponse(false);
		});
		const { poller, redis } = makePoller({
			fetchFn,
			now: () => now,
			subscriptions: [{ sourcePlatformId: 'broken' }, { sourcePlatformId: CHANNEL_ID }]
		});

		poller.start();
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
		poller.stop();
		const firstFail = JSON.parse(redis.store.get('sirubot:social:chzzk:fail:broken') ?? '{}') as { count: number; nextRetryAt: number };
		expect(firstFail).toMatchObject({ count: 1, nextRetryAt: now + 60_000 });

		// 30s later, broken channel is skipped due to backoff.
		now += 30_000;
		poller.start();
		await settle();
		poller.stop();
		expect(fetchFn).toHaveBeenCalledTimes(2);

		// Repeated failures keep backing off exponentially and never stop healthy polling.
		for (let round = 0; round < 5; round++) {
			now += 60 * 60 * 1000;
			poller.start();
			await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2 + (round + 1) * 2));
			poller.stop();
		}
	});

	it('opens the circuit breaker after five consecutive widespread failed ticks', async () => {
		let now = 1_700_000_000_000;
		const fetchFn = vi.fn(async () => {
			throw new Error('blocked');
		});
		const subscriptions = [{ sourcePlatformId: 'ch-1' }, { sourcePlatformId: 'ch-2' }, { sourcePlatformId: 'ch-3' }];
		const { poller } = makePoller({ fetchFn, now: () => now, subscriptions });
		// 30초 주기로 15분 동안 돌려요. 채널별 백오프 때문에 시도하는 틱과 건너뛰는 틱이 섞여요.
		for (let tick = 0; tick <= 30; tick++) {
			if (tick > 0) now += 30_000;
			poller.start();
			await settle();
			poller.stop();
		}
		expect(fetchFn).toHaveBeenCalledTimes(15);

		// 여전히 30분 봉쇄 구간 안이라 폴링하지 않아요.
		now += 5 * 60 * 1000;
		poller.start();
		await settle();
		poller.stop();
		expect(fetchFn).toHaveBeenCalledTimes(15);
	});

	it('polls with bounded concurrency and extends the lock on long sweeps', async () => {
		let active = 0;
		let peak = 0;
		const fetchFn = vi.fn(async () => {
			active++;
			peak = Math.max(peak, active);
			await new Promise((resolve) => setTimeout(resolve, 15));
			active--;
			return liveResponse(false);
		});
		const subscriptions = Array.from({ length: 10 }, (_, i) => ({ sourcePlatformId: `ch-${i}` }));
		const { poller, redis } = makePoller({ fetchFn, subscriptions });
		poller.start();
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(10));
		poller.stop();
		expect(peak).toBeGreaterThan(1);
		expect(peak).toBeLessThanOrEqual(6);
		expect(redis.extendLock).toHaveBeenCalled();
	});

	it('counts subscription DB failures as failed ticks instead of swallowing them as an empty list', async () => {
		const findMany = vi.fn().mockRejectedValue(new Error('db down'));
		const { poller, redis } = makePoller({ fetchFn: vi.fn(), findMany });
		for (let tick = 1; tick <= 5; tick++) {
			poller.start();
			await vi.waitFor(() => expect(findMany).toHaveBeenCalledTimes(tick));
			poller.stop();
		}
		poller.start();
		await settle();
		poller.stop();
		expect(findMany).toHaveBeenCalledTimes(5);
		expect(redis.set).not.toHaveBeenCalled();
	});
});
