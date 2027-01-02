import type { PrismaClient } from '@sirubot/prisma';
import type { SocialEvent } from '@sirubot/utils';
import { ChzzkApiError, fetchChzzkLiveStatus, fetchChzzkLiveThumbnail, type ChzzkLiveStatus } from './chzzkApi.ts';
import type { FetchFn } from '../utils/fetch.ts';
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
import type { NotifierRedis } from './redis.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('chzzkPoller');

const TICK_MS = 30_000;
const LOCK_KEY = 'sirubot:social:chzzk:poll-lock';
const LOCK_TTL_SECONDS = 25;
const LOCK_EXTEND_INTERVAL_MS = 10_000;
const LOCK_EXTEND_EVERY_ITEMS = 6;
const POLL_CONCURRENCY = 6;
const STATE_KEY_PREFIX = 'sirubot:social:chzzk:live:';
const STATE_TTL_SECONDS = 7 * 24 * 60 * 60;
const FAIL_KEY_PREFIX = 'sirubot:social:chzzk:fail:';
const FAILURE_TTL_SECONDS = 24 * 60 * 60;
const FAILURE_BACKOFF_BASE_MS = 60_000;
const FAILURE_BACKOFF_MAX_MS = 30 * 60 * 1000;
const INTERVAL_ONLINE_MS = 2 * 60 * 1000;
const INTERVAL_OFFLINE_MS = 5 * 60 * 1000;
const SUBSCRIPTION_CACHE_MS = 60_000;

interface ChannelState {
	isLive: boolean;
	liveId: string | null;
	lastPolledAt: number;
}

interface PolledChzzkChannel {
	sourcePlatformId: string;
	sourceName: string | null;
}

export class ChzzkPoller extends SubscriptionPoller {
	private readonly fetchFn: FetchFn;
	private readonly dispatcher: { dispatch(event: SocialEvent): Promise<void> };
	private subscriptionsCache: { channels: PolledChzzkChannel[]; cachedAt: number } | null = null;

	public constructor(options: {
		redis: NotifierRedis;
		getDb: () => PrismaClient | null;
		dispatcher: { dispatch(event: SocialEvent): Promise<void> };
		fetchFn?: FetchFn;
		now?: () => number;
	}) {
		super(options, {
			name: 'chzzkPoller',
			intervalMs: TICK_MS,
			lockKey: LOCK_KEY,
			lockTtlSeconds: LOCK_TTL_SECONDS,
			logger,
			startMessage: '치지직 폴러를 시작해요.',
			breakerOpenMessage: `치지직 폴링이 ${BREAKER_THRESHOLD}틱 연속 실패: 30분간 봉쇄해요.`
		});
		this.fetchFn = options.fetchFn ?? fetch;
		this.dispatcher = options.dispatcher;
	}

	protected override async pollOnce(db: PrismaClient, now: number): Promise<PollOutcome> {
		const channels = await this.getChannels(db, now);
		// DB 오류를 빈 목록으로 삼키지 않아야 서킷 브레이커가 동작해요.
		if (!channels) return 'failed';
		if (channels.length === 0) return 'skipped';

		let attempted = 0;
		let failed = 0;
		let lockLost = false;
		const maybeExtendLock = this.createLockExtender(LOCK_EXTEND_INTERVAL_MS, LOCK_EXTEND_EVERY_ITEMS);

		await runWithConcurrency(
			channels,
			POLL_CONCURRENCY,
			async (channel) => {
				if (!(await maybeExtendLock())) {
					lockLost = true;
					return;
				}
				if (this.isStopped || lockLost) return;
				const result = await this.pollChannel(channel, now);
				if (result === 'ok') attempted++;
				if (result === 'failed') {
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

	private async pollChannel(channel: PolledChzzkChannel, now: number): Promise<'ok' | 'failed' | 'skipped'> {
		const channelId = channel.sourcePlatformId;
		const failKey = `${FAIL_KEY_PREFIX}${channelId}`;
		const failure = await this.readJsonState<ChannelFailureState>(failKey, isValidChannelFailureState);
		if (failure && now < failure.nextRetryAt) return 'skipped';

		const state = await this.readJsonState<ChannelState>(
			`${STATE_KEY_PREFIX}${channelId}`,
			(s) => typeof s.isLive === 'boolean' && typeof s.lastPolledAt === 'number'
		);
		const interval = state?.isLive ? INTERVAL_ONLINE_MS : INTERVAL_OFFLINE_MS;
		if (state && now - state.lastPolledAt < interval) return 'skipped';

		let status: ChzzkLiveStatus;
		try {
			status = await fetchChzzkLiveStatus(channelId, this.fetchFn);
		} catch (error) {
			if (error instanceof ChzzkApiError && error.status === 404) {
				const { state: notFound, confirmed } = nextNotFoundState(failure, now, {
					baseMs: FAILURE_BACKOFF_BASE_MS,
					maxMs: FAILURE_BACKOFF_MAX_MS
				});
				if (confirmed) {
					logger.warn(`치지직 채널 ${channelId}을(를) 계속 찾을 수 없어요. 삭제된 채널 같아요. 구독을 정리해 주세요.`);
					await this.saveState(channelId, { isLive: false, liveId: null, lastPolledAt: now });
				} else {
					logger.warn(`치지직 채널 ${channelId}을(를) 찾을 수 없어요 (404, ${notFound.notFoundCount}회).`);
				}
				await this.options.redis.set(failKey, JSON.stringify(notFound), FAILURE_TTL_SECONDS);
				return 'skipped';
			}
			const count = (failure?.count ?? 0) + 1;
			const backoffMs = nextBackoffMs(count, FAILURE_BACKOFF_BASE_MS, FAILURE_BACKOFF_MAX_MS);
			await this.options.redis.set(failKey, JSON.stringify({ count, nextRetryAt: now + backoffMs }), FAILURE_TTL_SECONDS);
			logger.warn(`치지직 채널 ${channelId} 폴링 실패 (${count}회, ${Math.round(backoffMs / 1000)}s 백오프):`, String(error));
			return 'failed';
		}

		try {
			await this.handleTransition(channel, state, status);
			if (failure) await this.options.redis.del(failKey);
			return 'ok';
		} catch (error) {
			logger.warn(`치지직 채널 ${channelId} 이벤트 전송 실패:`, String(error));
			return 'failed';
		}
	}

	private async getChannels(db: PrismaClient, now: number): Promise<PolledChzzkChannel[] | null> {
		if (this.subscriptionsCache && now - this.subscriptionsCache.cachedAt < SUBSCRIPTION_CACHE_MS) {
			return this.subscriptionsCache.channels;
		}
		try {
			const rows = await db.socialSubscription.findMany({
				where: { platform: 'chzzk', status: 'active' },
				select: { sourcePlatformId: true, sourceName: true }
			});
			const unique = new Map<string, string | null>();
			for (const row of rows) unique.set(row.sourcePlatformId, row.sourceName);
			const channels = [...unique.entries()].map(([sourcePlatformId, sourceName]) => ({ sourcePlatformId, sourceName }));
			this.subscriptionsCache = { channels, cachedAt: now };
			return channels;
		} catch (error) {
			logger.error('치지직 구독 목록 조회 실패: 이번 틱은 실패로 기록해요:', String(error));
			return null;
		}
	}

	private async handleTransition(channel: PolledChzzkChannel, state: ChannelState | null, status: ChzzkLiveStatus): Promise<void> {
		const channelId = channel.sourcePlatformId;
		const now = this.now();
		if (!state) {
			// 첫 관찰은 상태만 동기화해 재시작 직후 알림 폭발을 막아요.
			await this.saveState(channelId, { isLive: status.isLive, liveId: status.liveId, lastPolledAt: now });
			return;
		}
		const isNewBroadcastId = status.liveId !== null && state.liveId !== null && status.liveId !== state.liveId;
		if (status.isLive && (!state.isLive || isNewBroadcastId)) {
			const author = status.channelName ?? channel.sourceName ?? channelId;
			const publishedAt = this.now();
			const event: SocialEvent = {
				platform: 'chzzk',
				sourceId: channelId,
				contentId: status.liveId ?? `${channelId}-${publishedAt}`,
				title: status.liveTitle ?? `${author} 방송 시작!`,
				url: status.liveId ? `https://chzzk.naver.com/live/${status.liveId}` : `https://chzzk.naver.com/${channelId}`,
				thumbnail: status.thumbnailUrl ?? (await fetchChzzkLiveThumbnail(channelId, this.fetchFn)),
				author,
				publishedAt
			};
			logger.info(`치지직 뱅온 감지: ${author} (${channelId})`);
			await this.dispatcher.dispatch(event);
		}
		await this.saveState(channelId, { isLive: status.isLive, liveId: status.liveId, lastPolledAt: now });
	}

	private async saveState(channelId: string, state: ChannelState): Promise<void> {
		await this.options.redis.set(`${STATE_KEY_PREFIX}${channelId}`, JSON.stringify(state), STATE_TTL_SECONDS);
	}
}
