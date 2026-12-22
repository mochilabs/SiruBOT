import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { PrismaClient } from '@sirubot/prisma';
import type { SocialDispatcher } from '../services/dispatcher.ts';
import pubsubRoutes from './pubsub.ts';

const HUB_SECRET = 'websub-secret';
const CHANNEL_ID = 'UCxxxxxxxxxxxxxxxxxxxxxx';
const TOPIC_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;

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

function sign(raw: string, secret = HUB_SECRET): string {
	return `sha256=${createHmac('sha256', secret).update(raw, 'utf8').digest('hex')}`;
}

function makeDb(activeChannelIds: string[] = [CHANNEL_ID]) {
	return {
		socialSubscription: {
			findFirst: vi.fn(async ({ where }: { where: { platform: string; sourcePlatformId: string; status: string } }) =>
				where.platform === 'youtube' && where.status === 'active' && activeChannelIds.includes(where.sourcePlatformId)
					? { id: 'sub-1' }
					: null
			)
		}
	} as unknown as PrismaClient;
}

async function start(options: { hubSecret?: string; db?: PrismaClient | null } = {}) {
	const dispatch = vi.fn(async () => ({ delivery: Promise.resolve() }));
	const db = 'db' in options ? (options.db ?? null) : makeDb();
	const app = Fastify();
	app.addContentTypeParser(['application/atom+xml', 'application/xml', 'text/xml'], { parseAs: 'string' }, (_request, body, done) =>
		done(null, body)
	);
	await pubsubRoutes(app, {
		dispatcher: { accept: dispatch } as unknown as SocialDispatcher,
		hubSecret: options.hubSecret ?? HUB_SECRET,
		getDb: () => db
	});
	await app.ready();
	return { app, dispatch, db };
}

describe('pubsub routes', () => {
	const apps: FastifyInstance[] = [];

	afterEach(async () => {
		await Promise.all(apps.splice(0).map((instance) => instance.close()));
	});

	it('echoes the WebSub challenge on verification GET when an active subscription exists', async () => {
		const { app, db } = await start();
		apps.push(app);
		const response = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=subscribe&hub.challenge=challenge-1&hub.topic=${encodeURIComponent(TOPIC_URL)}&hub.lease_seconds=86400`
		});
		expect(response.statusCode).toBe(200);
		expect(response.body).toBe('challenge-1');
		expect(db?.socialSubscription.findFirst).toHaveBeenCalledWith({
			where: { platform: 'youtube', sourcePlatformId: CHANNEL_ID, status: 'active' },
			select: { id: true }
		});
	});

	it('returns 403 on GET when the push endpoint is disabled (no hub secret)', async () => {
		const { app } = await start({ hubSecret: '' });
		apps.push(app);
		const response = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=subscribe&hub.challenge=challenge-1&hub.topic=${encodeURIComponent(TOPIC_URL)}`
		});
		expect(response.statusCode).toBe(403);
	});

	it('returns 403 on GET when hub.mode is not subscribe', async () => {
		const { app } = await start();
		apps.push(app);
		const unsubscribe = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=unsubscribe&hub.challenge=challenge-1&hub.topic=${encodeURIComponent(TOPIC_URL)}`
		});
		expect(unsubscribe.statusCode).toBe(403);

		const missingMode = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.challenge=challenge-1&hub.topic=${encodeURIComponent(TOPIC_URL)}`
		});
		expect(missingMode.statusCode).toBe(403);
	});

	it('answers 400 when the challenge is missing', async () => {
		const { app } = await start();
		apps.push(app);
		const response = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=subscribe&hub.topic=${encodeURIComponent(TOPIC_URL)}`
		});
		expect(response.statusCode).toBe(400);
	});

	it('answers 400 when hub.topic is missing or not a YouTube uploads feed URL', async () => {
		const { app } = await start();
		apps.push(app);
		const missingTopic = await app.inject({
			method: 'GET',
			url: '/pubsub/youtube?hub.mode=subscribe&hub.challenge=challenge-1'
		});
		expect(missingTopic.statusCode).toBe(400);

		const wrongHost = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=subscribe&hub.challenge=challenge-1&hub.topic=${encodeURIComponent('https://evil.example/feeds/videos.xml?channel_id=' + CHANNEL_ID)}`
		});
		expect(wrongHost.statusCode).toBe(400);

		const wrongPath = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=subscribe&hub.challenge=challenge-1&hub.topic=${encodeURIComponent('https://www.youtube.com/watch?v=abc123')}`
		});
		expect(wrongPath.statusCode).toBe(400);
	});

	it('returns 404 when no active YouTube subscription exists for the topic channel', async () => {
		const { app } = await start({ db: makeDb([]) });
		apps.push(app);
		const response = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=subscribe&hub.challenge=challenge-1&hub.topic=${encodeURIComponent(TOPIC_URL)}`
		});
		expect(response.statusCode).toBe(404);
	});

	it('returns 503 on GET when the database is unavailable', async () => {
		const { app } = await start({ db: null });
		apps.push(app);
		const response = await app.inject({
			method: 'GET',
			url: `/pubsub/youtube?hub.mode=subscribe&hub.challenge=challenge-1&hub.topic=${encodeURIComponent(TOPIC_URL)}`
		});
		expect(response.statusCode).toBe(503);
	});

	it('rejects callbacks with a bad HMAC signature', async () => {
		const { app, dispatch } = await start();
		apps.push(app);
		const response = await app.inject({
			method: 'POST',
			url: '/pubsub/youtube',
			payload: feedXml(),
			headers: { 'content-type': 'application/atom+xml', 'x-hub-signature': 'sha256=deadbeef' }
		});
		expect(response.statusCode).toBe(403);
		expect(dispatch).not.toHaveBeenCalled();
	});

	it('answers 403 when the push endpoint is disabled (no hub secret)', async () => {
		const { app } = await start({ hubSecret: '' });
		apps.push(app);
		const raw = feedXml();
		const response = await app.inject({
			method: 'POST',
			url: '/pubsub/youtube',
			payload: raw,
			headers: { 'content-type': 'application/atom+xml', 'x-hub-signature': sign(raw) }
		});
		expect(response.statusCode).toBe(403);
	});

	it('answers 200 quickly and dispatches entries for a valid signature', async () => {
		const { app, dispatch } = await start();
		apps.push(app);
		const raw = feedXml();
		const response = await app.inject({
			method: 'POST',
			url: '/pubsub/youtube',
			payload: raw,
			headers: { 'content-type': 'application/atom+xml', 'x-hub-signature': sign(raw) }
		});
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ ok: true });
		await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
		expect((dispatch.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({
			platform: 'youtube',
			contentId: 'abc123',
			sourceId: CHANNEL_ID
		});
	});
});
