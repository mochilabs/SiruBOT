import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@sirubot/prisma';
import { TwitchScheduler } from './twitchScheduler.ts';
import type { NotifierRedis } from './redis.ts';
import type { StreamOnlineSubscription, TwitchApiClient } from './twitchApi.ts';
import type { PollOutcome } from './pollingLoop.ts';

const CALLBACK = 'https://notifier.example.com/eventsub/twitch';

type Pollable = { pollOnce(db: PrismaClient): Promise<PollOutcome> };

function subscription(id: string, broadcasterUserId: string, overrides: Partial<StreamOnlineSubscription> = {}): StreamOnlineSubscription {
	return { id, broadcasterUserId, status: 'enabled', callbackUrl: CALLBACK, ...overrides };
}

/** A stand-in for Twitch that keeps its own list, so a second tick sees what the first one did. */
function setup(options: { active: string[]; existing?: StreamOnlineSubscription[] }) {
	const twitch = [...(options.existing ?? [])];
	const store = new Map<string, string>();
	const redis = {
		get: vi.fn(async (key: string) => store.get(key) ?? null),
		set: vi.fn(async (key: string, value: string) => void store.set(key, value))
	} as unknown as NotifierRedis;
	const findMany = vi.fn(async () => options.active.map((sourcePlatformId) => ({ sourcePlatformId })));
	const db = { socialSubscription: { findMany } } as unknown as PrismaClient;
	const client = {
		listStreamOnlineSubscriptions: vi.fn(async () => [...twitch]),
		createStreamOnlineSubscription: vi.fn(async ({ broadcasterUserId }: { broadcasterUserId: string; secret: string }) => {
			const id = `new-${broadcasterUserId}`;
			twitch.push(subscription(id, broadcasterUserId));
			return { subscriptionId: id };
		}),
		deleteSubscription: vi.fn(async (id: string) => {
			const index = twitch.findIndex((entry) => entry.id === id);
			if (index >= 0) twitch.splice(index, 1);
			return true;
		})
	};
	const poll = (eventSubSecret = 'secret') =>
		(
			new TwitchScheduler({
				redis,
				getDb: () => db,
				client: client as unknown as TwitchApiClient,
				callbackUrl: CALLBACK,
				eventSubSecret
			}) as unknown as Pollable
		).pollOnce(db);
	return { poll, client, findMany, ids: () => twitch.map((entry) => entry.id) };
}

describe('TwitchScheduler.pollOnce', () => {
	it('counts DB failures as failed ticks without touching Twitch', async () => {
		const { poll, client, findMany } = setup({ active: [], existing: [subscription('s1', '1')] });
		findMany.mockRejectedValueOnce(new Error('db down'));
		await expect(poll()).resolves.toBe('failed');
		expect(client.deleteSubscription).not.toHaveBeenCalled();
	});

	it('changes nothing when the Twitch list cannot be read', async () => {
		const { poll, client } = setup({ active: ['1'] });
		client.listStreamOnlineSubscriptions.mockRejectedValueOnce(new Error('twitch down'));
		await expect(poll()).resolves.toBe('failed');
		expect(client.createStreamOnlineSubscription).not.toHaveBeenCalled();
	});

	it('creates only the missing subscriptions and is idle on the next tick', async () => {
		const { poll, client, ids } = setup({ active: ['1', '2'], existing: [subscription('s1', '1')] });
		await expect(poll()).resolves.toBe('ok');
		await expect(poll()).resolves.toBe('ok');
		expect(client.createStreamOnlineSubscription).toHaveBeenCalledTimes(1);
		expect(client.createStreamOnlineSubscription).toHaveBeenCalledWith({ broadcasterUserId: '2', callbackUrl: CALLBACK, secret: 'secret' });
		expect(client.deleteSubscription).not.toHaveBeenCalled();
		expect(ids()).toEqual(['s1', 'new-2']);
	});

	it('replaces a subscription Twitch revoked', async () => {
		const { poll, ids } = setup({ active: ['1'], existing: [subscription('s1', '1', { status: 'notification_failures_exceeded' })] });
		await expect(poll()).resolves.toBe('ok');
		expect(ids()).toEqual(['new-1']);
	});

	it('drops unused and duplicate subscriptions but leaves other callbacks alone', async () => {
		const { poll, ids } = setup({
			active: ['1'],
			existing: [
				subscription('s1', '1'),
				subscription('s1-again', '1'),
				subscription('unused', '2'),
				subscription('other', '3', { callbackUrl: 'https://beta.example.com/eventsub/twitch' })
			]
		});
		await expect(poll()).resolves.toBe('ok');
		expect(ids()).toEqual(['s1', 'other']);
	});

	it('cleans up even when no guild follows a streamer any more', async () => {
		const { poll, ids } = setup({ active: [], existing: [subscription('s1', '1')] });
		await expect(poll()).resolves.toBe('ok');
		expect(ids()).toEqual([]);
	});

	it('recreates every subscription after the secret changes, retrying failed deletes', async () => {
		const { poll, client, ids } = setup({ active: ['1'], existing: [subscription('s1', '1')] });
		await poll('old-secret');
		expect(ids()).toEqual(['s1']);

		client.deleteSubscription.mockResolvedValueOnce(false);
		client.createStreamOnlineSubscription.mockRejectedValueOnce(new Error('409'));
		await expect(poll('new-secret')).resolves.toBe('failed');
		await expect(poll('new-secret')).resolves.toBe('ok');
		expect(ids()).toEqual(['new-1']);
		expect(client.createStreamOnlineSubscription).toHaveBeenLastCalledWith(expect.objectContaining({ secret: 'new-secret' }));
	});

	it('counts Twitch create failures as failed ticks', async () => {
		const { poll, client } = setup({ active: ['1', '2'] });
		client.createStreamOnlineSubscription.mockRejectedValueOnce(new Error('twitch down'));
		await expect(poll()).resolves.toBe('failed');
		expect(client.createStreamOnlineSubscription).toHaveBeenCalledTimes(2);
	});
});
