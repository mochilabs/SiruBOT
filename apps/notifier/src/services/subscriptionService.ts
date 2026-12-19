import { randomUUID } from 'node:crypto';
import type { PrismaClient, SocialSubscription } from '@sirubot/prisma';
import type { SocialWebhookCreateRequest } from '@sirubot/utils';
import type { z } from 'zod';
import { socialSubscriptionCreateSchema, socialSubscriptionUpdateSchema } from '@sirubot/utils';
import type { FetchFn } from '../utils/fetch.ts';
import { getLogger } from '../utils/logger.ts';
import type { NotifierRedis } from './redis.ts';
import type { SecretStorage } from './secretStorage.ts';
import type { TwitchApiClient } from './twitchApi.ts';
import { twitchSubscriptionStateKey } from './twitchScheduler.ts';
import type { SocialWebhookHub } from './webhookHub.ts';

const logger = getLogger('subscriptionService');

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
	twitchClient: TwitchApiClient | null;
	redis: NotifierRedis;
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

function prismaErrorCode(error: unknown): string | null {
	if (error instanceof Error && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
		return (error as { code: string }).code;
	}
	return null;
}

async function deleteDiscordWebhook(webhookId: string, webhookToken: string, fetchFn: FetchFn = fetch): Promise<void> {
	try {
		await fetchFn(`https://discord.com/api/webhooks/${webhookId}/${webhookToken}`, {
			method: 'DELETE',
			signal: AbortSignal.timeout(WEBHOOK_DELETE_TIMEOUT_MS)
		});
	} catch {}
}

export class SocialSubscriptionService {
	public constructor(private readonly deps: SubscriptionServiceDeps) {}

	private async releaseTwitchEventSub(broadcasterId: string): Promise<void> {
		const { twitchClient, redis } = this.deps;
		if (!twitchClient) return;
		const stateKey = twitchSubscriptionStateKey(broadcasterId);
		try {
			const raw = await redis.get(stateKey);
			if (!raw) return;
			const state = JSON.parse(raw) as { subscriptionId?: unknown };
			if (typeof state.subscriptionId !== 'string') return;
			if (await twitchClient.deleteSubscription(state.subscriptionId)) {
				await redis.del(stateKey);
				logger.info(`트위치 EventSub 구독 해지: ${broadcasterId} → ${state.subscriptionId}`);
			}
		} catch (error) {
			logger.warn(error, '[notifier] 트위치 EventSub 구독 정리 실패: Twitch 만료(약 10일)까지 남아요');
		}
	}

	public async list(db: PrismaClient, guildId: string): Promise<PublicSubscription[]> {
		const rows = await db.socialSubscription.findMany({ where: { guildId }, orderBy: { createdAt: 'desc' } });
		return rows.map(publicSubscription);
	}

	public async create(
		db: PrismaClient,
		guildId: string,
		body: SubscriptionCreateInput
	): Promise<{ ok: true; subscription: PublicSubscription } | SubscriptionFailure> {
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
		// Twitch EventSub 구독은 스트리머 단위라 공유돼요. 마지막 활성 구독일 때만 해지해요.
		const remainingTwitch =
			row.platform === 'twitch'
				? await db.socialSubscription.count({
						where: { platform: 'twitch', sourcePlatformId: row.sourcePlatformId, status: 'active', id: { not: row.id } }
					})
				: 0;
		await db.socialSubscription.delete({ where: { id } });
		void deleteDiscordWebhook(row.webhookId, this.deps.secretStorage.openWebhookToken(row.webhookToken), this.deps.fetchFn);
		if (row.platform === 'twitch' && remainingTwitch === 0) void this.releaseTwitchEventSub(row.sourcePlatformId);
		return { ok: true };
	}

	public async removeAllForGuild(db: PrismaClient, guildId: string): Promise<{ deleted: number }> {
		const rows = await db.socialSubscription.findMany({ where: { guildId } });
		if (rows.length === 0) return { deleted: 0 };
		await db.socialSubscription.deleteMany({ where: { guildId } });
		for (const row of rows) {
			void deleteDiscordWebhook(row.webhookId, this.deps.secretStorage.openWebhookToken(row.webhookToken), this.deps.fetchFn);
		}
		const twitchSources = [...new Set(rows.filter((row) => row.platform === 'twitch').map((row) => row.sourcePlatformId))];
		if (twitchSources.length > 0) {
			const activeGroups = await db.socialSubscription.groupBy({
				by: ['sourcePlatformId'],
				where: { platform: 'twitch', sourcePlatformId: { in: twitchSources }, status: 'active' },
				_count: { _all: true }
			});
			const stillActive = new Set(activeGroups.filter((group) => group._count._all > 0).map((group) => group.sourcePlatformId));
			for (const sourcePlatformId of twitchSources) {
				if (!stillActive.has(sourcePlatformId)) void this.releaseTwitchEventSub(sourcePlatformId);
			}
		}
		return { deleted: rows.length };
	}
}
