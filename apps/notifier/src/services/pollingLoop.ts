import type { PrismaClient } from '@sirubot/prisma';
import type { SocialPlatform } from '@sirubot/utils';
import { getLogger } from '../utils/logger.ts';
import type { NotifierRedis } from './redis.ts';

const logger = getLogger('pollingLoop');

export const BREAKER_THRESHOLD = 5;
export const BREAKER_COOLDOWN_MS = 30 * 60 * 1000;
export const GLOBAL_FAILURE_MIN_ATTEMPTED = 3;
export const GLOBAL_FAILURE_RATIO = 0.8;

export async function runWithConcurrency<T>(
	items: readonly T[],
	concurrency: number,
	worker: (item: T) => Promise<void>,
	shouldStop: () => boolean = () => false
): Promise<void> {
	if (items.length === 0) return;
	let nextIndex = 0;
	const workerCount = Math.min(Math.max(1, concurrency), items.length);
	const runners = Array.from({ length: workerCount }, async () => {
		while (!shouldStop()) {
			const index = nextIndex++;
			if (index >= items.length) return;
			await worker(items[index]);
		}
	});
	await Promise.all(runners);
}

export function isGlobalPollFailure(attempted: number, failed: number): boolean {
	return attempted >= GLOBAL_FAILURE_MIN_ATTEMPTED && failed / attempted >= GLOBAL_FAILURE_RATIO;
}

export interface ChannelFailureState {
	count: number;
	nextRetryAt: number;
	notFoundCount?: number;
}

export function isValidChannelFailureState(state: ChannelFailureState): boolean {
	return (
		typeof state.count === 'number' && Number.isFinite(state.count) && typeof state.nextRetryAt === 'number' && Number.isFinite(state.nextRetryAt)
	);
}

export function nextBackoffMs(failureCount: number, baseMs: number, maxMs: number): number {
	return Math.min(baseMs * 2 ** Math.max(0, failureCount - 1), maxMs);
}

const NOT_FOUND_CONFIRM_COUNT = 3;
const NOT_FOUND_COOLDOWN_MS = 6 * 60 * 60 * 1000;

// A single 404 can be an upstream glitch, so the long cooldown waits for consecutive ones.
export function nextNotFoundState(
	previous: ChannelFailureState | null,
	now: number,
	backoff: { baseMs: number; maxMs: number }
): { state: ChannelFailureState; confirmed: boolean } {
	const notFoundCount = (previous?.notFoundCount ?? 0) + 1;
	const confirmed = notFoundCount >= NOT_FOUND_CONFIRM_COUNT;
	const delayMs = confirmed ? NOT_FOUND_COOLDOWN_MS : nextBackoffMs(notFoundCount, backoff.baseMs, backoff.maxMs);
	return { state: { count: (previous?.count ?? 0) + 1, notFoundCount, nextRetryAt: now + delayMs }, confirmed };
}

export type NotifierLogger = ReturnType<typeof getLogger>;

export type PollOutcome = 'ok' | 'failed' | 'skipped';

export type PollingErrorPolicy = 'continue' | 'abort';

export interface PollingLoopOptions {
	name: string;
	intervalMs: number;
	runImmediately?: boolean;
	errorPolicy?: PollingErrorPolicy;
	onError?: (error: unknown) => void;
	tick: () => Promise<void>;
}

export class PollingLoop {
	private readonly options: PollingLoopOptions;
	private timer: ReturnType<typeof setTimeout> | null = null;
	private ticking = false;
	private currentTick: Promise<void> = Promise.resolve();
	private stopped = true;
	/** start/stop마다 증가해 이전 세대 타이머 연쇄를 무효화해요. */
	private generation = 0;

	public constructor(options: PollingLoopOptions) {
		this.options = options;
	}

	public get isRunning(): boolean {
		return !this.stopped;
	}

	public start(): void {
		if (!this.stopped) return;
		this.stopped = false;
		const generation = ++this.generation;
		if (this.options.runImmediately ?? true) void this.runTick(generation);
		else this.scheduleNext(generation);
	}

	public stop(): void {
		this.stopped = true;
		this.generation++;
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}

	public settled(): Promise<void> {
		return this.currentTick;
	}

	private scheduleNext(generation: number): void {
		if (this.stopped || generation !== this.generation) return;
		this.timer = setTimeout(() => void this.runTick(generation), this.options.intervalMs);
	}

	private async runTick(generation: number): Promise<void> {
		if (this.stopped || generation !== this.generation) return;
		try {
			if (!this.ticking) {
				this.currentTick = this.tickOnce();
				await this.currentTick;
			}
		} finally {
			this.scheduleNext(generation);
		}
	}

	private async tickOnce(): Promise<void> {
		this.ticking = true;
		try {
			await this.options.tick();
		} catch (error) {
			this.reportError(error);
			if (this.options.errorPolicy === 'abort') this.stopped = true;
		} finally {
			this.ticking = false;
		}
	}

	private reportError(error: unknown): void {
		if (this.options.onError) {
			this.options.onError(error);
			return;
		}
		logger.error(`${this.options.name} 틱 실패:`, String(error));
	}
}

export interface SubscriptionPollerOptions {
	redis: NotifierRedis;
	getDb: () => PrismaClient | null;
	now?: () => number;
}

export interface SubscriptionPollerConfig {
	name: string;
	intervalMs: number;
	lockKey: string;
	lockTtlSeconds: number;
	logger: NotifierLogger;
	startMessage: string;
	breakerOpenMessage: string;
}

export abstract class SubscriptionPoller {
	private readonly loop: PollingLoop;
	private readonly config: SubscriptionPollerConfig;
	private consecutiveFailures = 0;
	private breakerOpenUntil = 0;
	private stopRequested = false;
	private activeLockToken: string | null = null;
	protected readonly now: () => number;

	protected constructor(
		protected readonly options: SubscriptionPollerOptions,
		config: SubscriptionPollerConfig
	) {
		this.config = config;
		this.now = options.now ?? Date.now;
		this.loop = new PollingLoop({ name: config.name, intervalMs: config.intervalMs, tick: () => this.pollTick() });
	}

	public start(): void {
		if (this.loop.isRunning) return;
		this.config.logger.info(this.config.startMessage);
		this.stopRequested = false;
		this.loop.start();
	}

	public stop(): void {
		this.stopRequested = true;
		this.loop.stop();
	}

	public settled(): Promise<void> {
		return this.loop.settled();
	}

	protected get isStopped(): boolean {
		return this.stopRequested;
	}

	protected async extendLock(): Promise<boolean> {
		if (!this.activeLockToken) return true;
		return this.options.redis.extendLock(this.config.lockKey, this.activeLockToken, this.config.lockTtlSeconds);
	}

	protected createLockExtender(intervalMs: number, everyItems: number): () => Promise<boolean> {
		let lastExtendAt = Date.now();
		let processed = 0;
		let inflight: Promise<boolean> | null = null;
		let lost = false;
		return async () => {
			if (lost) return false;
			if (inflight) return inflight;
			processed++;
			if (processed < everyItems && Date.now() - lastExtendAt < intervalMs) return true;
			processed = 0;
			lastExtendAt = Date.now();
			inflight = this.extendLock()
				.then((ok) => {
					if (!ok) lost = true;
					return ok;
				})
				.finally(() => {
					inflight = null;
				});
			return inflight;
		};
	}

	private async pollTick(): Promise<void> {
		const now = this.now();
		if (now < this.breakerOpenUntil) return;
		const lockToken = await this.options.redis.acquireLock(this.config.lockKey, this.config.lockTtlSeconds);
		if (!lockToken) return;
		this.activeLockToken = lockToken;
		try {
			const db = this.options.getDb();
			if (!db) return;

			const outcome = await this.pollOnce(db, now);
			if (outcome === 'skipped') return;
			if (outcome === 'failed') {
				this.consecutiveFailures++;
				if (this.consecutiveFailures >= BREAKER_THRESHOLD) {
					this.breakerOpenUntil = this.now() + BREAKER_COOLDOWN_MS;
					this.consecutiveFailures = 0;
					this.config.logger.error(this.config.breakerOpenMessage);
				}
			} else {
				this.consecutiveFailures = 0;
			}
		} finally {
			this.activeLockToken = null;
			await this.options.redis.releaseLock(this.config.lockKey, lockToken);
		}
	}

	protected abstract pollOnce(db: PrismaClient, now: number): Promise<PollOutcome>;

	// null (query failed) counts the tick toward the breaker
	protected async loadActiveSourceIds(db: PrismaClient, platform: SocialPlatform, label: string): Promise<string[] | null> {
		try {
			const rows = await db.socialSubscription.findMany({ where: { platform, status: 'active' }, select: { sourcePlatformId: true } });
			return [...new Set(rows.map((row) => row.sourcePlatformId))];
		} catch (error) {
			this.config.logger.error(`${label} 구독 목록 조회 실패: 이번 틱은 실패로 기록해요:`, String(error));
			return null;
		}
	}

	protected async readJsonState<T>(key: string, isValid: (state: T) => boolean): Promise<T | null> {
		const raw = await this.options.redis.get(key);
		if (!raw) return null;
		try {
			const parsed = JSON.parse(raw) as T;
			return isValid(parsed) ? parsed : null;
		} catch {
			return null;
		}
	}
}
