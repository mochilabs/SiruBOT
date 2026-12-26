import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { PrismaClient } from '@sirubot/prisma';
import { eventsubRoutes } from '../routes/eventsub.ts';
import pubsubRoutes from '../routes/pubsub.ts';
import { ChzzkPoller } from './chzzkPoller.ts';
import { SocialDispatcher } from './dispatcher.ts';
import type { NotifierRedis } from './redis.ts';
import { YouTubeScheduler } from './youtubeScheduler.ts';

const SECRET = 'callback-secret';
const CHZZK_CHANNEL = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const YOUTUBE_CHANNEL = 'UCxxxxxxxxxxxxxxxxxxxxxx';

class FakeRedis {
	public store = new Map<string, string>();
	public acquireLock = vi.fn(async () => 'token');
	public releaseLock = vi.fn(async () => undefined);
	public get = vi.fn(async (key: string) => this.store.get(key) ?? null);
	public set = vi.fn(async (key: string, value: string) => {
		this.store.set(key, value);
	});
	public del = vi.fn(async (key: string) => {
		this.store.delete(key);
	});
	public incrWithTtl = vi.fn(async () => 1);
}

function makeWorld(sourceId: string) {
	const log = new Set<string>();
	const state = { down: false, failCreateOf: null as string | null };
	const assertUp = () => {
		if (state.down) throw new Error('connection reset');
	};
	const db = {
		socialEventLog: {
			findUnique: vi.fn(async ({ where }: { where: { platform_contentId: { contentId: string } } }) => {
				assertUp();
				return log.has(where.platform_contentId.contentId) ? { id: 'log' } : null;
			}),
			create: vi.fn(async ({ data }: { data: { contentId: string } }) => {
				assertUp();
				if (state.failCreateOf === data.contentId) throw new Error('connection reset');
				if (log.has(data.contentId)) throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
				log.add(data.contentId);
				return {};
			})
		},
		socialSubscription: {
			findMany: vi.fn(async (query: { select?: unknown }) => {
				// 폴러의 채널 목록 조회는 살려 두고 전송 대상 조회만 끊어요.
				if (query.select) return [{ sourcePlatformId: sourceId, sourceName: '시루' }];
				assertUp();
				return [
					{ id: 'sub-1', webhookId: 'wh-1', webhookToken: 'tok', messageTemplate: null, showThumbnail: true, sourcePlatformId: sourceId }
				];
			}),
			update: vi.fn(async () => ({}))
		}
	} as unknown as PrismaClient;
	const redis = new FakeRedis();
	const send = vi.fn(async () => new Response(null, { status: 204 }));
	const dispatcher = new SocialDispatcher({
		getDb: () => db,
		redis: redis as unknown as NotifierRedis,
		fetchFn: send as never,
		sleep: async () => {}
	});
	return { db, redis, send, dispatcher, state };
}

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

const apps: FastifyInstance[] = [];
afterEach(async () => {
	await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function eventsubApp(dispatcher: SocialDispatcher, acceptTimeoutMs?: number) {
	const app = Fastify();
	apps.push(app);
	await eventsubRoutes(app, { dispatcher, secret: SECRET, acceptTimeoutMs });
	await app.ready();
	return () => {
		const raw = JSON.stringify({
			subscription: { type: 'stream.online' },
			event: {
				id: 'stream-1',
				broadcaster_user_id: '999',
				broadcaster_user_login: 'siru',
				broadcaster_user_name: '시루',
				started_at: new Date().toISOString()
			}
		});
		const timestamp = new Date().toISOString();
		const signature = createHmac('sha256', SECRET).update(`msg-1${timestamp}${raw}`).digest('hex');
		return app.inject({
			method: 'POST',
			url: '/eventsub/twitch',
			payload: raw,
			headers: {
				'content-type': 'application/json',
				'twitch-eventsub-message-id': 'msg-1',
				'twitch-eventsub-message-timestamp': timestamp,
				'twitch-eventsub-message-signature': `sha256=${signature}`,
				'twitch-eventsub-message-type': 'notification'
			}
		});
	};
}

function feedXml(...videoIds: string[]): string {
	const entries = videoIds
		.map(
			(id) =>
				`<entry><title>새 영상</title><yt:videoId>${id}</yt:videoId><published>2026-10-19T10:00:00.000Z</published><author><name>시루</name></author></entry>`
		)
		.join('');
	return `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015"><yt:channelId>${YOUTUBE_CHANNEL}</yt:channelId>${entries}</feed>`;
}

describe('치지직 폴링', () => {
	it('DB 오류가 났으면 상태를 넘기지 않고 다음 폴링에서 한 번만 알려요', async () => {
		const world = makeWorld(CHZZK_CHANNEL);
		let now = 1_700_000_000_000;
		const key = `sirubot:social:chzzk:live:${CHZZK_CHANNEL}`;
		world.redis.store.set(key, JSON.stringify({ isLive: false, liveId: null, lastPolledAt: now - 10 * 60 * 1000 }));
		const poller = new ChzzkPoller({
			redis: world.redis as unknown as NotifierRedis,
			getDb: () => world.db,
			dispatcher: world.dispatcher,
			fetchFn: (async () =>
				new Response(
					JSON.stringify({ code: 200, content: { channelId: CHZZK_CHANNEL, status: 'OPEN', liveId: 'live-9', liveImageUrl: 'x' } })
				)) as never,
			now: () => now
		});
		const tick = async () => {
			poller.start();
			await vi.waitFor(() => expect(world.redis.releaseLock).toHaveBeenCalled());
			poller.stop();
			world.redis.releaseLock.mockClear();
			now += 10 * 60 * 1000;
		};

		world.state.down = true;
		await tick();
		expect(world.send).not.toHaveBeenCalled();
		expect(JSON.parse(world.redis.store.get(key)!).isLive).toBe(false);

		world.state.down = false;
		await tick();
		await tick();
		expect(world.send).toHaveBeenCalledTimes(1);
		expect(JSON.parse(world.redis.store.get(key)!).isLive).toBe(true);
	});

	it('멈춘 뒤에도 진행 중인 틱이 끝날 때까지 기다릴 수 있어요', async () => {
		const world = makeWorld(CHZZK_CHANNEL);
		let answer!: () => void;
		const fetchFn = vi.fn(
			() =>
				new Promise<Response>((resolve) => {
					answer = () => resolve(new Response(JSON.stringify({ code: 200, content: { status: 'CLOSE' } })));
				})
		);
		const poller = new ChzzkPoller({
			redis: world.redis as unknown as NotifierRedis,
			getDb: () => world.db,
			dispatcher: world.dispatcher,
			fetchFn: fetchFn as never
		});
		poller.start();
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalled());
		poller.stop();
		let settled = false;
		const waiting = poller.settled().then(() => (settled = true));
		await nextTurn();
		expect(settled).toBe(false);
		answer();
		await waiting;
		expect(world.redis.releaseLock).toHaveBeenCalled();
	});
});

describe('트위치 콜백', () => {
	it('DB 오류면 503이고, 재전송 때 보낸 뒤 그다음 재전송은 중복으로 보내지 않아요', async () => {
		const world = makeWorld('999');
		const notify = await eventsubApp(world.dispatcher);

		world.state.down = true;
		expect((await notify()).statusCode).toBe(503);

		world.state.down = false;
		expect((await notify()).statusCode).toBe(200);
		expect((await notify()).statusCode).toBe(200);
		await world.dispatcher.drain();
		expect(world.send).toHaveBeenCalledTimes(1);
	});

	it('웹훅 전송을 기다리지 않고 200을 보내고, drain은 전송이 끝날 때까지 기다려요', async () => {
		const world = makeWorld('999');
		let release!: () => void;
		world.send.mockImplementation(() => new Promise<Response>((resolve) => (release = () => resolve(new Response(null, { status: 204 })))));
		const notify = await eventsubApp(world.dispatcher);
		expect((await notify()).statusCode).toBe(200);
		await vi.waitFor(() => expect(world.send).toHaveBeenCalledTimes(1));
		let drained = false;
		const draining = world.dispatcher.drain().then(() => (drained = true));
		await nextTurn();
		expect(drained).toBe(false);
		release();
		await draining;
	});

	it('DB가 응답하지 않으면 시간 제한 안에 503을 보내요', async () => {
		const world = makeWorld('999');
		vi.mocked(world.db.socialEventLog.findUnique).mockReturnValueOnce(new Promise(() => {}) as never);
		const notify = await eventsubApp(world.dispatcher, 20);
		expect((await notify()).statusCode).toBe(503);
	});
});

describe('유튜브', () => {
	async function pubsubApp(dispatcher: SocialDispatcher, db: PrismaClient) {
		const app = Fastify();
		apps.push(app);
		app.addContentTypeParser('application/atom+xml', { parseAs: 'string' }, (_request, body, done) => done(null, body));
		await pubsubRoutes(app, { dispatcher, hubSecret: SECRET, getDb: () => db });
		await app.ready();
		return (raw: string) =>
			app.inject({
				method: 'POST',
				url: '/pubsub/youtube',
				payload: raw,
				headers: {
					'content-type': 'application/atom+xml',
					'x-hub-signature': `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}`
				}
			});
	}

	it('일부만 기록된 뒤 재전송돼도 이미 보낸 영상은 다시 보내지 않아요', async () => {
		const world = makeWorld(YOUTUBE_CHANNEL);
		const notify = await pubsubApp(world.dispatcher, world.db);

		world.state.failCreateOf = 'video-2';
		expect((await notify(feedXml('video-1', 'video-2'))).statusCode).toBe(503);
		await world.dispatcher.drain();
		expect(world.send).toHaveBeenCalledTimes(1);

		world.state.failCreateOf = null;
		expect((await notify(feedXml('video-1', 'video-2'))).statusCode).toBe(200);
		await world.dispatcher.drain();
		expect(world.send).toHaveBeenCalledTimes(2);
	});

	it('RSS 감사가 DB 오류를 만나면 감사 표시를 남기지 않아 다음 틱에 다시 해요', async () => {
		const world = makeWorld(YOUTUBE_CHANNEL);
		const scheduler = new YouTubeScheduler({
			redis: world.redis as unknown as NotifierRedis,
			getDb: () => world.db,
			dispatcher: world.dispatcher,
			callbackUrl: null,
			hubSecret: null,
			fetchFn: (async () => new Response(feedXml('video-1'))) as never
		});
		const tick = async () => {
			scheduler.start();
			await vi.waitFor(() => expect(world.redis.releaseLock).toHaveBeenCalled());
			scheduler.stop();
			world.redis.releaseLock.mockClear();
		};

		world.state.down = true;
		await tick();
		expect(world.redis.store.has(`sirubot:social:youtube:audit:${YOUTUBE_CHANNEL}`)).toBe(false);

		world.state.down = false;
		await tick();
		expect(world.send).toHaveBeenCalledTimes(1);
	});
});
