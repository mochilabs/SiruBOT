import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerAppErrorHandler } from '@sirubot/app-kit';
import socialLookupRoutes from './socialLookup.ts';
import { requireAuth } from '../plugins/auth.ts';
import type { TwitchApiClient } from '../services/twitchApi.ts';
import type { FetchFn } from '../utils/fetch.ts';
import { getLogger } from '../utils/logger.ts';

const AUTH_KEY = 'notifier-test-key';
const authHeader = { authorization: AUTH_KEY };

describe('socialLookup routes', () => {
	const apps: FastifyInstance[] = [];

	afterEach(async () => {
		await Promise.all(apps.splice(0).map((app) => app.close()));
	});

	async function build(options: { twitchClient?: TwitchApiClient | null; fetchFn?: FetchFn } = {}): Promise<FastifyInstance> {
		const app = Fastify();
		registerAppErrorHandler(app, { logger: getLogger('test') });
		await socialLookupRoutes(app, {
			guard: requireAuth(AUTH_KEY),
			twitchClient: options.twitchClient ?? null,
			fetchFn: options.fetchFn
		});
		await app.ready();
		apps.push(app);
		return app;
	}

	it('searches chzzk channels and validates keyword length', async () => {
		const fetchFn: FetchFn = vi.fn(
			async () =>
				new Response(JSON.stringify({ code: 200, content: { data: [{ channel: { channelId: 'ch1', channelName: '시루' } }] } }), {
					status: 200
				})
		);
		const app = await build({ fetchFn });
		const bad = await app.inject({ method: 'GET', url: '/v1/social/chzzk/search?keyword=', headers: authHeader });
		expect(bad.statusCode).toBe(400);

		const ok = await app.inject({ method: 'GET', url: '/v1/social/chzzk/search?keyword=siru', headers: authHeader });
		expect(ok.statusCode).toBe(200);
		expect(ok.json()).toMatchObject({ channels: [{ channelId: 'ch1', channelName: '시루' }] });
	});

	it('resolves a YouTube channel via injected fetchFn', async () => {
		const fetchFn: FetchFn = vi.fn(
			async () => new Response('<html><title>시루 - YouTube</title>"channelId":"UC1234567890123456789012"</html>', { status: 200 })
		);
		const app = await build({ fetchFn });
		const res = await app.inject({
			method: 'POST',
			url: '/v1/social/youtube/resolve',
			headers: authHeader,
			payload: { input: '@siru' }
		});
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({ channelId: 'UC1234567890123456789012', channelName: '시루' });
	});

	it('resolves a Twitch user or returns 503 when unconfigured', async () => {
		const appNoTwitch = await build({ twitchClient: null });
		const unconfigured = await appNoTwitch.inject({
			method: 'POST',
			url: '/v1/social/twitch/resolve',
			headers: authHeader,
			payload: { login: 'sirubot' }
		});
		expect(unconfigured.statusCode).toBe(503);

		const twitchClient = {
			getTwitchUser: vi.fn(async () => ({ id: '111', login: 'sirubot', displayName: '시루' }))
		} as unknown as TwitchApiClient;
		const app = await build({ twitchClient });
		const ok = await app.inject({
			method: 'POST',
			url: '/v1/social/twitch/resolve',
			headers: authHeader,
			payload: { login: 'sirubot' }
		});
		expect(ok.statusCode).toBe(200);
		expect(ok.json()).toEqual({ id: '111', login: 'sirubot', displayName: '시루' });
	});
});
