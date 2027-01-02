import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@sirubot/prisma';
import { YouTubeScheduler } from './youtubeScheduler.ts';
import type { NotifierRedis } from './redis.ts';

const CHANNEL_ID = 'UCxxxxxxxxxxxxxxxxxxxxxx';
const NOW = 1_700_000_000_000;
const LEASE_KEY = `sirubot:social:youtube:lease:${CHANNEL_ID}`;
const AUDIT_KEY = `sirubot:social:youtube:audit:${CHANNEL_ID}`;

type Pollable = { pollOnce(db: PrismaClient, now: number): Promise<'ok' | 'failed' | 'skipped'> };

function feedXml(): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
	<link rel="hub" href="https://pubsubhubbub.appspot.com/" />
	<title>시루 채널</title>
	<yt:channelId>${CHANNEL_ID}</yt:channelId>
	<entry>
		<title>새 영상</title>
		<link rel="alternate" href="https://www.youtube.com/watch?v=abc123" />
		<yt:videoId>abc123</yt:videoId>
		<published>2026-10-19T10:00:00.000Z</published>
		<author><name>시루</name></author>
	</entry>
</feed>`;
}

function makeScheduler(options: {
	findMany: ReturnType<typeof vi.fn>;
	fetchFn?: ReturnType<typeof vi.fn>;
	callbackUrl?: string | null;
	hubSecret?: string | null;
	now?: () => number;
}) {
	const store = new Map<string, string>();
	const redis = {
		store,
		acquireLock: vi.fn(async () => 'token'),
		extendLock: vi.fn(async () => true),
		releaseLock: vi.fn(async () => undefined),
		get: vi.fn(async (key: string) => store.get(key) ?? null),
		set: vi.fn(async (key: string, value: string) => {
			store.set(key, value);
		}),
		del: vi.fn(async (key: string) => {
			store.delete(key);
		})
	};
	const db = { socialSubscription: { findMany: options.findMany } } as unknown as PrismaClient;
	const fetchFn = options.fetchFn ?? vi.fn(async () => new Response(feedXml(), { status: 200 }));
	const dispatch = vi.fn(async () => {});
	const scheduler = new YouTubeScheduler({
		redis: redis as unknown as NotifierRedis,
		getDb: () => db,
		dispatcher: { dispatch },
		callbackUrl: options.callbackUrl ?? null,
		hubSecret: options.hubSecret ?? null,
		fetchFn: fetchFn as never,
		now: options.now ?? (() => NOW)
	});
	return { scheduler: scheduler as unknown as Pollable & YouTubeScheduler, db, redis, fetchFn, dispatch };
}

describe('YouTubeScheduler.pollOnce', () => {
	it('counts DB failures as failed ticks so silent lease loss is visible to the breaker', async () => {
		const { scheduler, db, fetchFn } = makeScheduler({ findMany: vi.fn().mockRejectedValue(new Error('db down')) });
		await expect(scheduler.pollOnce(db, NOW)).resolves.toBe('failed');
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('skips when there are no active subscriptions', async () => {
		const { scheduler, db } = makeScheduler({ findMany: vi.fn(async () => []) });
		await expect(scheduler.pollOnce(db, NOW)).resolves.toBe('skipped');
	});

	it('audits the RSS feed and dispatches entries when the push is not configured', async () => {
		const { scheduler, db, redis, fetchFn, dispatch } = makeScheduler({
			findMany: vi.fn(async () => [{ sourcePlatformId: CHANNEL_ID }])
		});
		await expect(scheduler.pollOnce(db, NOW)).resolves.toBe('ok');
		expect(fetchFn).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
		expect((dispatch.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({ platform: 'youtube', contentId: 'abc123' });
		expect(redis.store.has(AUDIT_KEY)).toBe(true);
	});

	it('renews the WebSub lease when it is missing and records it in redis', async () => {
		const fetchFn = vi.fn(async (url: string) =>
			url.includes('pubsubhubbub') ? new Response(null, { status: 202 }) : new Response(feedXml(), { status: 200 })
		);
		const { scheduler, db, redis } = makeScheduler({
			findMany: vi.fn(async () => [{ sourcePlatformId: CHANNEL_ID }]),
			fetchFn,
			callbackUrl: 'https://notifier.example.com/pubsub/youtube',
			hubSecret: 'hub-secret'
		});
		await expect(scheduler.pollOnce(db, NOW)).resolves.toBe('ok');
		expect(JSON.parse(redis.store.get(LEASE_KEY) ?? '{}')).toMatchObject({ leaseUntil: NOW + 432_000_000 });
	});

	it('does not re-subscribe while the remaining lease is far from expiry', async () => {
		const { scheduler, db, fetchFn } = makeScheduler({
			findMany: vi.fn(async () => [{ sourcePlatformId: CHANNEL_ID }]),
			fetchFn: vi.fn(async () => new Response(feedXml(), { status: 200 })),
			callbackUrl: 'https://notifier.example.com/pubsub/youtube',
			hubSecret: 'hub-secret'
		});
		await scheduler.pollOnce(db, NOW);
		const hubCalls = fetchFn.mock.calls.filter(([url]) => String(url).includes('pubsubhubbub')).length;
		await scheduler.pollOnce(db, NOW);
		expect(fetchFn.mock.calls.filter(([url]) => String(url).includes('pubsubhubbub'))).toHaveLength(hubCalls);
	});

	it('isolates 404 channels with a cooldown and never reports a global failure', async () => {
		const fetchFn = vi.fn(async () => new Response('', { status: 404 }));
		const { scheduler, db, redis } = makeScheduler({
			findMany: vi.fn(async () => [{ sourcePlatformId: CHANNEL_ID }]),
			fetchFn
		});
		// 404 쿨다운에 걸린 채널은 시도로 세지 않아요. 그래서 이 틱은 성공도 실패도 아니에요.
		await expect(scheduler.pollOnce(db, NOW)).resolves.toBe('skipped');
		expect(redis.store.has(`sirubot:social:youtube:audit-fail:${CHANNEL_ID}`)).toBe(true);
		await expect(scheduler.pollOnce(db, NOW + 60_000)).resolves.toBe('skipped');
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('applies the long cooldown only after three consecutive 404s', async () => {
		const fetchFn = vi.fn(async () => new Response('', { status: 404 }));
		const { scheduler, db, redis } = makeScheduler({ findMany: vi.fn(async () => [{ sourcePlatformId: CHANNEL_ID }]), fetchFn });
		const delays: number[] = [];
		let now = NOW;
		for (let i = 0; i < 3; i++) {
			await scheduler.pollOnce(db, now);
			const { nextRetryAt } = JSON.parse(redis.store.get(`sirubot:social:youtube:audit-fail:${CHANNEL_ID}`) ?? '{}');
			delays.push((nextRetryAt - now) / 60_000);
			now = nextRetryAt;
		}
		expect(delays).toEqual([5, 10, 360]);
	});

	it('backs off a single failing channel without failing the tick globally', async () => {
		const fetchFn = vi.fn(async (url: string) =>
			url.includes('broken') ? new Response('', { status: 500 }) : new Response(feedXml(), { status: 200 })
		);
		const { scheduler, db, redis } = makeScheduler({
			findMany: vi.fn(async () => [{ sourcePlatformId: 'broken' }, { sourcePlatformId: CHANNEL_ID }]),
			fetchFn
		});
		await expect(scheduler.pollOnce(db, NOW)).resolves.toBe('ok');
		expect(redis.store.has('sirubot:social:youtube:audit-fail:broken')).toBe(true);
		expect(redis.store.has(AUDIT_KEY)).toBe(true);
	});

	it('reports a failed tick on widespread outages across multiple channels', async () => {
		const fetchFn = vi.fn(async () => new Response('', { status: 500 }));
		const { scheduler, db } = makeScheduler({
			findMany: vi.fn(async () => [{ sourcePlatformId: 'ch-1' }, { sourcePlatformId: 'ch-2' }, { sourcePlatformId: 'ch-3' }]),
			fetchFn
		});
		await expect(scheduler.pollOnce(db, NOW)).resolves.toBe('failed');
	});

	it('polls with bounded concurrency and calls extendLock during long sweeps', async () => {
		let active = 0;
		let peak = 0;
		const fetchFn = vi.fn(async () => {
			active++;
			peak = Math.max(peak, active);
			await new Promise((resolve) => setTimeout(resolve, 15));
			active--;
			return new Response(feedXml(), { status: 200 });
		});
		const channels = Array.from({ length: 10 }, (_, i) => ({ sourcePlatformId: `UC${String(i).padStart(22, 'x')}` }));
		const { scheduler, redis } = makeScheduler({ findMany: vi.fn(async () => channels), fetchFn });
		scheduler.start();
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(10));
		scheduler.stop();
		expect(peak).toBeGreaterThan(1);
		expect(peak).toBeLessThanOrEqual(6);
		expect(redis.extendLock).toHaveBeenCalled();
	});
});
