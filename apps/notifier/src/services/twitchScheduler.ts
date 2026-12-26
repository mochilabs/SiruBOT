import { createHash } from 'node:crypto';
import type { PrismaClient } from '@sirubot/prisma';
import { BREAKER_THRESHOLD, SubscriptionPoller, type PollOutcome } from './pollingLoop.ts';
import type { NotifierRedis } from './redis.ts';
import type { StreamOnlineSubscription, TwitchApiClient } from './twitchApi.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('twitchScheduler');

const TICK_MS = 60 * 60 * 1000;
const LOCK_KEY = 'sirubot:social:twitch:scheduler-lock';
const LOCK_TTL_SECONDS = 3_000;
const SECRET_FINGERPRINT_KEY = 'sirubot:social:twitch:secret-fingerprint';
const SECRET_FINGERPRINT_TTL_SECONDS = 30 * 24 * 60 * 60;
const HEALTHY_STATUSES = new Set(['enabled', 'webhook_callback_verification_pending']);

export class TwitchScheduler extends SubscriptionPoller {
	private readonly client: TwitchApiClient;
	private readonly callbackUrl: string;
	private readonly eventSubSecret: string;

	public constructor(options: {
		redis: NotifierRedis;
		getDb: () => PrismaClient | null;
		client: TwitchApiClient;
		callbackUrl: string;
		eventSubSecret: string;
		now?: () => number;
	}) {
		super(options, {
			name: 'twitchScheduler',
			intervalMs: TICK_MS,
			lockKey: LOCK_KEY,
			lockTtlSeconds: LOCK_TTL_SECONDS,
			logger,
			startMessage: '트위치 스케줄러를 시작해요.',
			breakerOpenMessage: `트위치 구독 동기화가 ${BREAKER_THRESHOLD}틱 연속 실패: 30분간 봉쇄해요.`
		});
		this.client = options.client;
		this.callbackUrl = options.callbackUrl;
		this.eventSubSecret = options.eventSubSecret;
	}

	/** Subscriptions don't expire, but Twitch revokes them after failed deliveries, so its own list is the source of truth. */
	protected override async pollOnce(db: PrismaClient): Promise<PollOutcome> {
		const broadcasterIds = await this.loadActiveSourceIds(db, 'twitch', '트위치');
		if (!broadcasterIds) return 'failed';

		let existing: StreamOnlineSubscription[];
		try {
			existing = (await this.client.listStreamOnlineSubscriptions()).filter((entry) => entry.callbackUrl === this.callbackUrl);
		} catch (error) {
			logger.warn('트위치 구독 목록 조회 실패:', String(error));
			return 'failed';
		}

		const missing = new Set(broadcasterIds);
		const obsolete: StreamOnlineSubscription[] = [];
		const secretChanged = await this.isSecretChanged();
		for (const entry of existing) {
			const usable = !secretChanged && HEALTHY_STATUSES.has(entry.status);
			if (!usable || !missing.delete(entry.broadcasterUserId)) obsolete.push(entry);
		}

		const deleted = await this.deleteAll(obsolete);
		// Saved only once every subscription signed with the old secret is gone, so a failed delete is retried next tick.
		if (deleted) await this.saveSecretFingerprint();
		const created = await this.createAll(missing);
		return deleted && created ? 'ok' : 'failed';
	}

	private async deleteAll(subscriptions: StreamOnlineSubscription[]): Promise<boolean> {
		let ok = true;
		for (const { id, status, broadcasterUserId } of subscriptions) {
			if (this.isStopped) return false;
			try {
				if (!(await this.client.deleteSubscription(id))) throw new Error('트위치가 삭제를 거절했어요.');
				logger.info(`트위치 구독 정리: ${broadcasterUserId} → ${id} (${status})`);
			} catch (error) {
				ok = false;
				logger.warn(`트위치 ${broadcasterUserId} 구독 삭제 실패:`, String(error));
			}
		}
		return ok;
	}

	private async createAll(broadcasterIds: Iterable<string>): Promise<boolean> {
		let ok = true;
		for (const broadcasterUserId of broadcasterIds) {
			if (this.isStopped) return false;
			try {
				const created = await this.client.createStreamOnlineSubscription({
					broadcasterUserId,
					callbackUrl: this.callbackUrl,
					secret: this.eventSubSecret
				});
				if (!created) throw new Error('응답에 구독 ID가 없어요.');
				logger.info(`트위치 구독 등록: ${broadcasterUserId} → ${created.subscriptionId}`);
			} catch (error) {
				ok = false;
				logger.warn(`트위치 ${broadcasterUserId} 구독 생성 실패:`, String(error));
			}
		}
		return ok;
	}

	private get secretFingerprint(): string {
		return createHash('sha256').update(this.eventSubSecret).digest('hex').slice(0, 16);
	}

	/** Twitch keeps signing with the secret a subscription was created with, and never reports which one that was. */
	private async isSecretChanged(): Promise<boolean> {
		const saved = await this.options.redis.get(SECRET_FINGERPRINT_KEY);
		return saved !== null && saved !== this.secretFingerprint;
	}

	private async saveSecretFingerprint(): Promise<void> {
		await this.options.redis.set(SECRET_FINGERPRINT_KEY, this.secretFingerprint, SECRET_FINGERPRINT_TTL_SECONDS);
	}
}
