import { randomUUID } from 'node:crypto';
import type { PrismaClient, SocialSubscription } from '@sirubot/prisma';
import type { SocialWebhookCreateRequest } from '@sirubot/utils';
import type { z } from 'zod';
import { socialSubscriptionCreateSchema, socialSubscriptionUpdateSchema } from '@sirubot/utils';
import type { FetchFn } from '../utils/fetch.ts';
import type { SecretStorage } from './secretStorage.ts';
import type { SocialWebhookHub } from './webhookHub.ts';
import { prismaErrorCode } from '../utils/prismaError.ts';

const WEBHOOK_DELETE_TIMEOUT_MS = 8_000;

type SubscriptionRow = Omit<SocialSubscription, 'webhookId' | 'webhookToken'>;

export type PublicSubscription = ReturnType<typeof publicSubscription>;

export type SubscriptionCreateInput = z.infer<typeof socialSubscriptionCreateSchema>;
export type SubscriptionUpdateInput = z.infer<typeof socialSubscriptionUpdateSchema>;

export type SubscriptionFailure = {
	ok: false;
	status: 404 | 409 | 502;
	error: string;
	message: string;
};

export interface SubscriptionServiceDeps {
	hub: SocialWebhookHub;
	secretStorage: SecretStorage;
	fetchFn?: FetchFn;
}

export function publicSubscription(row: SubscriptionRow) {
	return {
		id: row.id,
		guildId: row.guildId,
		platform: row.platform,
		sourcePlatformId: row.sourcePlatformId,
		sourceName: row.sourceName,
		targetChannelId: row.targetChannelId,
		messageTemplate: row.messageTemplate,
		webhookName: row.webhookName,
		webhookAvatarUrl: row.webhookAvatarUrl,
		showThumbnail: row.showThumbnail,
		status: row.status,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}

async function deleteDiscordWebhook(webhookId: string, webhookToken: string, fetchFn: FetchFn = fetch): Promise<void> {
	try {
		await fetchFn(`https://discord.com/api/webhooks/${webhookId}/${webhookToken}`, {
			method: 'DELETE',
			signal: AbortSignal.timeout(WEBHOOK_DELETE_TIMEOUT_MS)
		});
	} catch {}
}

function deleteStoredWebhook(
	secretStorage: SecretStorage,
	row: Pick<SocialSubscription, 'webhookId' | 'webhookToken'>,
	fetchFn: FetchFn | undefined
): void {
	const token = secretStorage.openWebhookToken(row.webhookToken);
	if (!token) return;
	void deleteDiscordWebhook(row.webhookId, token, fetchFn);
}

/** The shared Twitch EventSub subscription is not touched here: `TwitchScheduler` drops it once no guild uses the streamer. */
export class SocialSubscriptionService {
	public constructor(private readonly deps: SubscriptionServiceDeps) {}

	public async list(db: PrismaClient, guildId: string): Promise<PublicSubscription[]> {
		const rows = await db.socialSubscription.findMany({ where: { guildId }, orderBy: { createdAt: 'desc' } });
		return rows.map(publicSubscription);
	}

	public async create(
		db: PrismaClient,
		guildId: string,
		body: SubscriptionCreateInput
	): Promise<{ ok: true; subscription: PublicSubscription } | SubscriptionFailure> {
		const existing = await db.socialSubscription.findUnique({
			where: {
				guildId_platform_sourcePlatformId_targetChannelId: {
					guildId,
					platform: body.platform,
					sourcePlatformId: body.sourcePlatformId,
					targetChannelId: body.targetChannelId
				}
			}
		});
		if (existing) {
			return { ok: false, status: 409, error: 'duplicate_subscription', message: '이미 등록된 알림이에요.' };
		}

		const hubRequest: SocialWebhookCreateRequest = {
			requestId: randomUUID(),
			guildId,
			targetChannelId: body.targetChannelId,
			name: body.webhookName ?? `시루 소셜 알림: ${body.sourceName}`.slice(0, 80)
		};
		const { webhookId, webhookToken, error: hubError } = await this.deps.hub.requestWebhookCreate(hubRequest);
		if (hubError || !webhookId || !webhookToken) {
			return { ok: false, status: 502, error: 'webhook_create_failed', message: hubError ?? '웹훅을 만들지 못했어요.' };
		}

		try {
			const row = await db.socialSubscription.create({
				data: {
					guildId,
					platform: body.platform,
					sourcePlatformId: body.sourcePlatformId,
					sourceName: body.sourceName,
					targetChannelId: body.targetChannelId,
					messageTemplate: body.messageTemplate ?? null,
					webhookName: body.webhookName ?? null,
					webhookAvatarUrl: body.webhookAvatarUrl ?? null,
					showThumbnail: body.showThumbnail,
					webhookId,
					webhookToken: this.deps.secretStorage.sealWebhookToken(webhookToken)
				}
			});
			return { ok: true, subscription: publicSubscription(row) };
		} catch (error) {
			void deleteDiscordWebhook(webhookId, webhookToken, this.deps.fetchFn);
			if (prismaErrorCode(error) === 'P2002') {
				return { ok: false, status: 409, error: 'duplicate_subscription', message: '이미 등록된 알림이에요.' };
			}
			throw error;
		}
	}

	public async update(
		db: PrismaClient,
		guildId: string,
		id: string,
		data: SubscriptionUpdateInput
	): Promise<{ ok: true; subscription: PublicSubscription } | SubscriptionFailure> {
		try {
			// zod omits absent optional keys, so only the fields the caller sent are written.
			const row = await db.socialSubscription.update({ where: { id, guildId }, data });
			return { ok: true, subscription: publicSubscription(row) };
		} catch (error) {
			if (prismaErrorCode(error) === 'P2025') {
				return { ok: false, status: 404, error: 'subscription_not_found', message: '알림 구독을 찾을 수 없어요.' };
			}
			throw error;
		}
	}

	public async remove(db: PrismaClient, guildId: string, id: string): Promise<{ ok: true } | SubscriptionFailure> {
		const row = await db.socialSubscription.findFirst({ where: { id, guildId } });
		if (!row) {
			return { ok: false, status: 404, error: 'subscription_not_found', message: '알림 구독을 찾을 수 없어요.' };
		}
		await db.socialSubscription.delete({ where: { id } });
		deleteStoredWebhook(this.deps.secretStorage, row, this.deps.fetchFn);
		return { ok: true };
	}

	public async removeAllForGuild(db: PrismaClient, guildId: string): Promise<{ deleted: number }> {
		const rows = await db.socialSubscription.findMany({ where: { guildId } });
		if (rows.length === 0) return { deleted: 0 };
		await db.socialSubscription.deleteMany({ where: { guildId } });
		for (const row of rows) {
			deleteStoredWebhook(this.deps.secretStorage, row, this.deps.fetchFn);
		}
		return { deleted: rows.length };
	}
}
