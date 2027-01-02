import type { PrismaClient } from '@sirubot/prisma';
import type { SocialEvent } from '@sirubot/utils';
import {
	BREAKER_THRESHOLD,
	isGlobalPollFailure,
	isValidChannelFailureState,
	nextBackoffMs,
	nextNotFoundState,
	runWithConcurrency,
	SubscriptionPoller,
	type ChannelFailureState,
	type PollOutcome
} from './pollingLoop.ts';
import { fetchYouTubeUploadsFeed, parseYouTubeAtomFeed, subscribeYouTubeChannel, YOUTUBE_LEASE_SECONDS, YouTubeFeedError } from './youtubeWebSub.ts';
import type { FetchFn } from '../utils/fetch.ts';
import type { NotifierRedis } from './redis.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('youtubeScheduler');

const TICK_MS = 5 * 60 * 1000;
const LOCK_KEY = 'sirubot:social:youtube:scheduler-lock';
const LOCK_TTL_SECONDS = 270;
const LOCK_EXTEND_INTERVAL_MS = 60_000;
const LOCK_EXTEND_EVERY_ITEMS = 6;
const POLL_CONCURRENCY = 6;
const LEASE_KEY_PREFIX = 'sirubot:social:youtube:lease:';
const LEASE_FAIL_KEY_PREFIX = 'sirubot:social:youtube:lease-fail:';
const RENEW_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const LEASE_TTL_SECONDS = YOUTUBE_LEASE_SECONDS + 60;
const AUDIT_KEY_PREFIX = 'sirubot:social:youtube:audit:';
const AUDIT_FAIL_KEY_PREFIX = 'sirubot:social:youtube:audit-fail:';
const AUDIT_INTERVAL_BASE_SECONDS = 30 * 60;
const AUDIT_JITTER_SECONDS = 30 * 60;
const FAILURE_TTL_SECONDS = 24 * 60 * 60;
const FAILURE_BACKOFF_BASE_MS = 5 * 60 * 1000;
const FAILURE_BACKOFF_MAX_MS = 2 * 60 * 60 * 1000;

interface LeaseState {
	leaseUntil: number;
}

export class YouTubeScheduler extends SubscriptionPoller {
	private readonly fetchFn: FetchFn;
	private readonly dispatcher: { dispatch(event: SocialEvent): Promise<void> };
	private readonly callbackUrl: string | null;
	private readonly hubSecret: string | null;

	public constructor(options: {
		redis: NotifierRedis;
		getDb: () => PrismaClient | null;
		dispatcher: { dispatch(event: SocialEvent): Promise<void> };
		callbackUrl: string | null;
		hubSecret: string | null;
		fetchFn?: FetchFn;
		now?: () => number;
	}) {
		super(options, {
			name: 'youtubeScheduler',
			intervalMs: TICK_MS,
			lockKey: LOCK_KEY,
			lockTtlSeconds: LOCK_TTL_SECONDS,
			logger,
			startMessage: '유튜브 스케줄러를 시작해요.',
			breakerOpenMessage: `유튜브 스케줄러가 ${BREAKER_THRESHOLD}틱 연속 실패: 30분간 봉쇄해요.`
		});
		this.fetchFn = options.fetchFn ?? fetch;
		this.dispatcher = options.dispatcher;
		this.callbackUrl = options.callbackUrl;
		this.hubSecret = options.hubSecret;
	}

	protected override async pollOnce(db: PrismaClient, now: number): Promise<PollOutcome> {
		const channelIds = await this.loadActiveSourceIds(db, 'youtube', '유튜브');
		if (!channelIds) return 'failed';
		if (channelIds.length === 0) return 'skipped';

		let attempted = 0;
		let failed = 0;
		let lockLost = false;
		const maybeExtendLock = this.createLockExtender(LOCK_EXTEND_INTERVAL_MS, LOCK_EXTEND_EVERY_ITEMS);

		await runWithConcurrency(
			channelIds,
			POLL_CONCURRENCY,
			async (channelId) => {
				if (!(await maybeExtendLock())) {
					lockLost = true;
					return;
				}
				if (this.isStopped || lockLost) return;

				if (this.callbackUrl && this.hubSecret) {
					const leaseResult = await this.renewLease(channelId, now);
					if (leaseResult === 'ok') attempted++;
					if (leaseResult === 'failed') {
						attempted++;
						failed++;
					}
				}

				if (this.isStopped || lockLost) return;
				const auditResult = await this.auditFeed(channelId, now);
				if (auditResult === 'ok') attempted++;
				if (auditResult === 'failed') {
					attempted++;
					failed++;
				}
			},
			() => this.isStopped || lockLost
		);

		if (this.isStopped || lockLost) return 'skipped';
		// 백오프로 아무것도 시도하지 않은 틱은 회복의 증거가 아니에요. 연속 실패 수를 그대로 둬요.
		if (attempted === 0) return 'skipped';
		return isGlobalPollFailure(attempted, failed) ? 'failed' : 'ok';
	}

	private async renewLease(channelId: string, now: number): Promise<'ok' | 'failed' | 'skipped'> {
		if (!this.callbackUrl || !this.hubSecret) return 'skipped';
		const failKey = `${LEASE_FAIL_KEY_PREFIX}${channelId}`;
		const failure = await this.readJsonState<ChannelFailureState>(failKey, isValidChannelFailureState);
		if (failure && now < failure.nextRetryAt) return 'skipped';

		const lease = await this.readJsonState<LeaseState>(`${LEASE_KEY_PREFIX}${channelId}`, (s) => typeof s.leaseUntil === 'number');
		if (lease && lease.leaseUntil - now > RENEW_THRESHOLD_MS) return 'skipped';

		const ok = await subscribeYouTubeChannel({
			channelId,
			callbackUrl: this.callbackUrl,
			secret: this.hubSecret,
			fetchFn: this.fetchFn
		});
		if (ok) {
			await this.options.redis.set(
				`${LEASE_KEY_PREFIX}${channelId}`,
				JSON.stringify({ leaseUntil: now + YOUTUBE_LEASE_SECONDS * 1000 }),
				LEASE_TTL_SECONDS
			);
			if (failure) await this.options.redis.del(failKey);
			return 'ok';
		}
		const count = (failure?.count ?? 0) + 1;
		const backoffMs = nextBackoffMs(count, FAILURE_BACKOFF_BASE_MS, FAILURE_BACKOFF_MAX_MS);
		await this.options.redis.set(failKey, JSON.stringify({ count, nextRetryAt: now + backoffMs }), FAILURE_TTL_SECONDS);
		return 'failed';
	}

	// WebSub 재전송이 없어 놓친 영상을 저빈도 RSS 폴링으로 회수해요.
	private async auditFeed(channelId: string, now: number): Promise<'ok' | 'failed' | 'skipped'> {
		const failKey = `${AUDIT_FAIL_KEY_PREFIX}${channelId}`;
		const failure = await this.readJsonState<ChannelFailureState>(failKey, isValidChannelFailureState);
		if (failure && now < failure.nextRetryAt) return 'skipped';

		const auditKey = `${AUDIT_KEY_PREFIX}${channelId}`;
		if (await this.options.redis.get(auditKey)) return 'skipped';

		let xml: string;
		try {
			xml = await fetchYouTubeUploadsFeed(channelId, this.fetchFn);
		} catch (error) {
			if (error instanceof YouTubeFeedError && error.status === 404) {
				const { state: notFound, confirmed } = nextNotFoundState(failure, now, {
					baseMs: FAILURE_BACKOFF_BASE_MS,
					maxMs: FAILURE_BACKOFF_MAX_MS
				});
				logger.warn(
					`유튜브 채널 ${channelId} 피드를 찾을 수 없어요 (404, ${notFound.notFoundCount}회).${confirmed ? ' 쿨다운을 적용해요.' : ''}`
				);
				await this.options.redis.set(failKey, JSON.stringify(notFound), FAILURE_TTL_SECONDS);
				return 'skipped';
			}
			const count = (failure?.count ?? 0) + 1;
			const backoffMs = nextBackoffMs(count, FAILURE_BACKOFF_BASE_MS, FAILURE_BACKOFF_MAX_MS);
			await this.options.redis.set(failKey, JSON.stringify({ count, nextRetryAt: now + backoffMs }), FAILURE_TTL_SECONDS);
			logger.warn(`유튜브 채널 ${channelId} 감사 폴링 실패 (${count}회, ${Math.round(backoffMs / 1000)}s 백오프):`, String(error));
			return 'failed';
		}

		try {
			const { events } = parseYouTubeAtomFeed(xml);
			// 전송에 실패하면 감사 표시·채널 백오프를 남기지 않아 다음 틱에 바로 다시 해요.
			for (const event of events) await this.dispatcher.dispatch(event);
			const ttl = AUDIT_INTERVAL_BASE_SECONDS + Math.floor(Math.random() * AUDIT_JITTER_SECONDS);
			await this.options.redis.set(auditKey, '1', ttl);
			if (failure) await this.options.redis.del(failKey);
			return 'ok';
		} catch (error) {
			logger.warn(`유튜브 채널 ${channelId} 이벤트 전송 실패:`, String(error));
			return 'failed';
		}
	}
}
