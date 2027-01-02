import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient, SocialSubscription } from '@sirubot/prisma';
import { SecretStorage } from './secretStorage.ts';
import { SocialSubscriptionService } from './subscriptionService.ts';
import type { SocialWebhookHub } from './webhookHub.ts';

const GUILD_ID = '100000000000000001';
const CHANNEL_ID = '300000000000000003';
const SUB_ID = 'd7a1f3c5-2b8e-4a9d-8f61-3c2b5e7a9d41';

const CREATE_INPUT = {
	guildId: GUILD_ID,
	platform: 'chzzk' as const,
	sourcePlatformId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
	sourceName: '시루',
	targetChannelId: CHANNEL_ID,
	showThumbnail: true
};

function makeRow(overrides: Partial<SocialSubscription> = {}): SocialSubscription {
	return {
		id: SUB_ID,
		guildId: GUILD_ID,
		platform: 'chzzk',
		sourcePlatformId: CREATE_INPUT.sourcePlatformId,
		sourceName: '시루',
		targetChannelId: CHANNEL_ID,
		webhookId: 'wh-1',
		webhookToken: 'plain-token',
		messageTemplate: null,
		webhookName: null,
		webhookAvatarUrl: null,
		showThumbnail: true,
		status: 'active',
		createdAt: new Date('2026-10-01T00:00:00Z'),
		updatedAt: new Date('2026-10-01T00:00:00Z'),
		...overrides
	} as SocialSubscription;
}

function makeDeps(options: { secretStorage?: SecretStorage } = {}) {
	const requestWebhookCreate = vi.fn(async () => ({
		requestId: 'req-1',
		guildId: GUILD_ID,
		webhookId: 'wh-new',
		webhookToken: 'tok-new'
	}));
	const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
	const secretStorage = options.secretStorage ?? new SecretStorage({});
	const service = new SocialSubscriptionService({
		hub: { requestWebhookCreate } as unknown as SocialWebhookHub,
		secretStorage,
		fetchFn
	});
	return { service, requestWebhookCreate, fetchFn };
}

describe('SocialSubscriptionService', () => {
	it('returns 409 before creating a Discord webhook when a duplicate already exists', async () => {
		const { service, requestWebhookCreate, fetchFn } = makeDeps();
		const db = {
			socialSubscription: {
				findUnique: vi.fn(async () => makeRow()),
				create: vi.fn()
			}
		} as unknown as PrismaClient;

		const result = await service.create(db, GUILD_ID, CREATE_INPUT);
		expect(result).toEqual({
			ok: false,
			status: 409,
			error: 'duplicate_subscription',
			message: '이미 등록된 알림이에요.'
		});
		expect(requestWebhookCreate).not.toHaveBeenCalled();
		expect(db.socialSubscription.create).not.toHaveBeenCalled();
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('cleans up the newly created webhook and returns 409 on a P2002 race', async () => {
		const { service, requestWebhookCreate, fetchFn } = makeDeps();
		const db = {
			socialSubscription: {
				findUnique: vi.fn(async () => null),
				create: vi.fn(async () => {
					throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
				})
			}
		} as unknown as PrismaClient;

		const result = await service.create(db, GUILD_ID, CREATE_INPUT);
		expect(result).toMatchObject({ ok: false, status: 409, error: 'duplicate_subscription' });
		expect(requestWebhookCreate).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
		expect(fetchFn).toHaveBeenCalledWith('https://discord.com/api/webhooks/wh-new/tok-new', expect.objectContaining({ method: 'DELETE' }));
	});

	it('skips Discord webhook DELETE when openWebhookToken cannot decrypt the token', async () => {
		const sealer = new SecretStorage({ DATA_ENCRYPTION_KEY: 'primary-secret-key' });
		const readerWithoutKey = new SecretStorage({ NODE_ENV: 'production' });
		const sealed = sealer.sealWebhookToken('secret-token');
		const { service, fetchFn } = makeDeps({ secretStorage: readerWithoutKey });

		const row = makeRow({ webhookToken: sealed });
		const db = {
			socialSubscription: {
				findFirst: vi.fn(async () => row),
				findMany: vi.fn(async () => [row]),
				delete: vi.fn(async () => row),
				deleteMany: vi.fn(async () => ({ count: 1 }))
			}
		} as unknown as PrismaClient;

		await expect(service.remove(db, GUILD_ID, SUB_ID)).resolves.toEqual({ ok: true });
		await expect(service.removeAllForGuild(db, GUILD_ID)).resolves.toEqual({ deleted: 1 });
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('deletes the Discord webhook when openWebhookToken returns a valid token', async () => {
		const { service, fetchFn } = makeDeps();
		const row = makeRow({ webhookId: 'wh-ok', webhookToken: 'tok-ok' });
		const db = {
			socialSubscription: {
				findFirst: vi.fn(async () => row),
				delete: vi.fn(async () => row)
			}
		} as unknown as PrismaClient;

		await expect(service.remove(db, GUILD_ID, SUB_ID)).resolves.toEqual({ ok: true });
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
		expect(fetchFn).toHaveBeenCalledWith('https://discord.com/api/webhooks/wh-ok/tok-ok', expect.objectContaining({ method: 'DELETE' }));
	});
});
