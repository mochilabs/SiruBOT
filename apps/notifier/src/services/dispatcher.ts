import { extractSocialTemplateRoleIds, renderSocialContent, SOCIAL_PLATFORM_LABELS, type SocialEvent, type SocialPlatform } from '@sirubot/utils';
import type { PrismaClient, SocialSubscription } from '@sirubot/prisma';
import { getLogger } from '../utils/logger.ts';
import type { FetchFn } from '../utils/fetch.ts';
import { prismaErrorCode } from '../utils/prismaError.ts';
import type { NotifierRedis } from './redis.ts';
import { SecretStorage } from './secretStorage.ts';

const logger = getLogger('dispatcher');

const DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks';
const WEBHOOK_TIMEOUT_MS = 10_000;
const MAX_CONSECUTIVE_FAILURES = 5;
const FAILURE_COUNTER_TTL_SECONDS = 30 * 24 * 60 * 60;
const RETRY_AFTER_MAX_SECONDS = 60;
const MAX_DELIVERY_RETRIES = 2;
const TRANSIENT_RETRY_BASE_MS = 1_000;
const DELIVERY_CONCURRENCY = 8;
const EMBED_TITLE_MAX = 256;
// clock skew 및 짧은 예약 방송 유예; 과거 영상 대량 백필은 계속 차단해요.
export const PUBLISHED_AT_GRACE_MS = 15 * 60 * 1000;
// Twitch는 몇 초 안에 응답하지 않으면 전송 실패로 봐요.
export const CALLBACK_ACCEPT_TIMEOUT_MS = 5_000;

const PLATFORM_COLORS: Record<SocialPlatform, number> = {
	youtube: 0xff0000,
	twitch: 0x9146ff,
	chzzk: 0x00ffa3
};

interface SocialEmbed {
	title: string;
	url: string;
	color: number;
	author?: { name: string };
	image?: { url: string };
	footer: { text: string };
	timestamp: string;
}

interface SocialWebhookPayload {
	content?: string;
	embeds: SocialEmbed[];
	allowed_mentions: { parse: string[]; roles?: string[] };
	username?: string;
	avatar_url?: string;
}

export class SocialDispatcher {
	private readonly fetchFn: FetchFn;
	private readonly secretStorage: SecretStorage;
	private readonly sleep: (ms: number) => Promise<void>;
	private readonly inFlight = new Set<Promise<unknown>>();

	public constructor(
		private readonly options: {
			getDb: () => PrismaClient | null;
			redis: NotifierRedis;
			fetchFn?: FetchFn;
			secretStorage?: SecretStorage;
			sleep?: (ms: number) => Promise<void>;
		}
	) {
		this.fetchFn = options.fetchFn ?? fetch;
		this.secretStorage = options.secretStorage ?? new SecretStorage({});
		this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	}

	public async dispatch(event: SocialEvent): Promise<void> {
		const { delivery } = await this.accept(event);
		await delivery;
	}

	/** 구독 조회와 이벤트 기록까지 끝나면 resolve해요. 실패하면 reject하니 호출부가 다시 시도해야 해요. */
	public async accept(event: SocialEvent): Promise<{ delivery: Promise<void> }> {
		const claimed = this.track(this.claim(event));
		const delivery = this.track(claimed.then((subscriptions) => this.deliverAll(subscriptions, event)));
		await claimed;
		return { delivery };
	}

	public async drain(): Promise<void> {
		while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
	}

	private track<T>(work: Promise<T>): Promise<T> {
		this.inFlight.add(work);
		const done = () => void this.inFlight.delete(work);
		work.then(done, done);
		return work;
	}

	private async claim(event: SocialEvent): Promise<SocialSubscription[]> {
		const db = this.options.getDb();
		if (!db) throw new Error('DB 연결이 없어요.');

		const existing = await db.socialEventLog.findUnique({
			where: { platform_contentId: { platform: event.platform, contentId: event.contentId } }
		});
		if (existing) return [];

		const createdAtCutoff = Number.isFinite(event.publishedAt) ? new Date(event.publishedAt + PUBLISHED_AT_GRACE_MS) : new Date(0);
		let subscriptions: SocialSubscription[];
		try {
			subscriptions = await db.socialSubscription.findMany({
				where: {
					platform: event.platform,
					sourcePlatformId: event.sourceId,
					status: 'active',
					createdAt: { lte: createdAtCutoff }
				}
			});
		} catch (error) {
			// 중복 기록을 남기기 전이라 다음 폴링·재전송에서 다시 시도돼요
			logger.error('구독 목록 조회 실패: 이벤트 알림을 다음에 다시 시도해요:', String(error));
			throw error;
		}
		try {
			await db.socialEventLog.create({ data: { platform: event.platform, contentId: event.contentId, payload: event } });
		} catch (error) {
			if (prismaErrorCode(error) === 'P2002') return [];
			throw error;
		}
		return subscriptions;
	}

	private async deliverAll(subscriptions: SocialSubscription[], event: SocialEvent): Promise<void> {
		// Bounded fan-out: each delivery can sleep on a 429, so do not open one socket per subscription.
		for (let i = 0; i < subscriptions.length; i += DELIVERY_CONCURRENCY) {
			await Promise.allSettled(subscriptions.slice(i, i + DELIVERY_CONCURRENCY).map((subscription) => this.deliver(subscription, event)));
		}
	}

	private buildEmbed(event: SocialEvent, showThumbnail: boolean): SocialEmbed {
		const title = event.title.length > EMBED_TITLE_MAX ? `${event.title.slice(0, EMBED_TITLE_MAX - 1)}…` : event.title;
		const published = new Date(event.publishedAt);
		return {
			title,
			url: event.url,
			color: PLATFORM_COLORS[event.platform],
			author: { name: event.author },
			image: showThumbnail && event.thumbnail ? { url: event.thumbnail } : undefined,
			footer: { text: `${SOCIAL_PLATFORM_LABELS[event.platform]} 알림` },
			timestamp: Number.isNaN(published.getTime()) ? new Date().toISOString() : published.toISOString()
		};
	}

	public buildPayload(subscription: SocialSubscription, event: SocialEvent): SocialWebhookPayload {
		const embed = this.buildEmbed(event, subscription.showThumbnail !== false);
		const template = subscription.messageTemplate;
		const payload: SocialWebhookPayload = template
			? {
					content: renderSocialContent(template, event),
					embeds: [embed],
					allowed_mentions: { parse: [], roles: extractSocialTemplateRoleIds(template) }
				}
			: { embeds: [embed], allowed_mentions: { parse: [] } };
		if (subscription.webhookName) payload.username = subscription.webhookName;
		if (subscription.webhookAvatarUrl) payload.avatar_url = subscription.webhookAvatarUrl;
		return payload;
	}

	private async deliver(subscription: SocialSubscription, event: SocialEvent): Promise<void> {
		const webhookToken = this.secretStorage.openWebhookToken(subscription.webhookToken);
		if (!webhookToken) {
			await this.markFailed(subscription, '웹훅 토큰을 복호할 수 없어요 (암호화 키 확인)');
			return;
		}
		const url = `${DISCORD_WEBHOOK_URL}/${subscription.webhookId}/${webhookToken}`;
		const payload = this.buildPayload(subscription, event);

		const response = await this.postWithRetry(url, payload);

		if (response?.ok) {
			await this.options.redis.del(this.failureKey(subscription.id));
			return;
		}
		if (response && (response.status === 404 || response.status === 410)) {
			await this.markFailed(subscription, '웹훅이 삭제됐어요 (404/410)');
			return;
		}
		const failures = await this.options.redis.incrWithTtl(this.failureKey(subscription.id), FAILURE_COUNTER_TTL_SECONDS);
		if (failures >= MAX_CONSECUTIVE_FAILURES) {
			await this.markFailed(subscription, `웹훅 전송이 ${MAX_CONSECUTIVE_FAILURES}회 연속 실패했어요`);
		}
	}

	// The event log already claims this content, so a failed subscription gets no later poll: retry it here.
	private async postWithRetry(url: string, payload: SocialWebhookPayload): Promise<Response | null> {
		for (let attempt = 0; ; attempt++) {
			const response = await this.postWebhook(url, payload);
			const waitMs = this.retryDelayMs(response, attempt);
			if (waitMs === null) return response;
			await this.sleep(waitMs);
		}
	}

	private retryDelayMs(response: Response | null, attempt: number): number | null {
		if (attempt >= MAX_DELIVERY_RETRIES) return null;
		const jitterMs = Math.random() * 250;
		if (response?.status === 429) {
			const raw = Number(response.headers.get('retry-after'));
			const delaySeconds = Number.isFinite(raw) && raw > 0 ? Math.min(raw, RETRY_AFTER_MAX_SECONDS) : 1;
			return delaySeconds * 1000 + jitterMs;
		}
		if (!response || response.status >= 500) return TRANSIENT_RETRY_BASE_MS * 3 ** attempt + jitterMs;
		return null;
	}

	private async postWebhook(url: string, payload: SocialWebhookPayload): Promise<Response | null> {
		try {
			return await this.fetchFn(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
				signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
			});
		} catch (error) {
			logger.warn('웹훅 POST 실패:', String(error));
			return null;
		}
	}

	private failureKey(subscriptionId: string): string {
		return `sirubot:social:delivery-fail:${subscriptionId}`;
	}

	private async markFailed(subscription: SocialSubscription, reason: string): Promise<void> {
		logger.warn(`구독 ${subscription.id}를 FAILED로 표시해요. ${reason}`);
		await this.options.redis.del(this.failureKey(subscription.id));
		const db = this.options.getDb();
		await db?.socialSubscription.update({ where: { id: subscription.id }, data: { status: 'failed' } }).catch(() => null);
	}
}
