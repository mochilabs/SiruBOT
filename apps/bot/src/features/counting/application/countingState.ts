import { MemoryCache, type CountingState, COUNTING_STATE_DEFAULT, enqueueOperation } from '@sirubot/utils';
import type { RedisStore } from '../../music/index.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';

const COUNTING_KEY_PREFIX = 'sirubot:counting:';
const COUNTING_STATE_TTL_SECONDS = 30 * 24 * 60 * 60;
const COUNTING_CACHE_TTL_MS = 10 * 60 * 1000;
const COUNTING_CACHE_MAX = 5_000;
const COUNTING_RETRY_MS = 5_000;

export function countingStateKey(guildId: string): string {
	return `${COUNTING_KEY_PREFIX}${guildId}`;
}

export interface CountingStateDeps {
	getRedisStore: () => Pick<RedisStore, 'getCacheHashFields' | 'setCacheHashFields' | 'deleteCacheValue'>;
}

export class CountingStateStore implements Stoppable {
	public readonly name = '카운팅 상태';

	private readonly memory = new MemoryCache<string, CountingState>({ ttl: COUNTING_CACHE_TTL_MS, maxSize: COUNTING_CACHE_MAX });
	/** Unflushed or failed writes live here separately so cache eviction never drops a pending save. */
	private readonly dirty = new Map<string, CountingState>();
	private readonly flushScheduled = new Set<string>();
	private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
	private readonly inFlight = new Set<Promise<void>>();
	private readonly chains = new Map<string, Promise<void>>();
	private stopped = false;

	public constructor(private readonly deps: CountingStateDeps) {}

	/**
	 * null means Redis could not be read (not connected, timeout). The caller must skip the message: judging it against
	 * the empty default and saving would overwrite the real count and best record once Redis is back.
	 */
	public async load(guildId: string): Promise<CountingState | null> {
		const pending = this.dirty.get(guildId);
		if (pending) return pending;

		const cached = this.memory.get(guildId);
		if (cached) return cached;

		const fields = await this.deps
			.getRedisStore()
			.getCacheHashFields(countingStateKey(guildId))
			.catch(() => null);
		if (fields === null) return null;
		if (fields.current !== undefined) {
			const state: CountingState = {
				current: Number.parseInt(fields.current, 10) || 0,
				lastUserId: fields.lastUserId && fields.lastUserId.length > 0 ? fields.lastUserId : null,
				best: Number.parseInt(fields.best, 10) || 0
			};
			this.memory.set(guildId, state);
			return state;
		}
		return COUNTING_STATE_DEFAULT;
	}

	/** Runs a guild's messages in arrival order, so stop() can wait for the save they are about to make. */
	public enqueue(guildId: string, task: () => Promise<void>): Promise<void> {
		if (this.stopped) return Promise.resolve();
		return enqueueOperation(this.chains, guildId, task);
	}

	public save(guildId: string, state: CountingState): void {
		this.memory.set(guildId, state);
		this.dirty.set(guildId, state);
		this.scheduleFlush(guildId);
	}

	private scheduleFlush(guildId: string): void {
		if (this.stopped || this.flushScheduled.has(guildId)) return;
		this.clearRetryTimer(guildId);
		this.flushScheduled.add(guildId);
		queueMicrotask(() => void this.flush(guildId));
	}

	private clearRetryTimer(guildId: string): void {
		const timer = this.retryTimers.get(guildId);
		if (timer) {
			clearTimeout(timer);
			this.retryTimers.delete(guildId);
		}
	}

	private scheduleRetry(guildId: string): void {
		if (this.stopped || this.retryTimers.has(guildId) || !this.dirty.has(guildId)) return;
		const timer = setTimeout(() => {
			this.retryTimers.delete(guildId);
			this.scheduleFlush(guildId);
		}, COUNTING_RETRY_MS);
		timer.unref?.();
		this.retryTimers.set(guildId, timer);
	}

	private flush(guildId: string): Promise<void> {
		if (!this.flushScheduled.delete(guildId)) return Promise.resolve();
		const state = this.dirty.get(guildId);
		if (!state) return Promise.resolve();
		const write: Promise<void> = (async () => {
			try {
				const saved = await this.deps.getRedisStore().setCacheHashFields(
					countingStateKey(guildId),
					{
						current: String(state.current),
						lastUserId: state.lastUserId ?? '',
						best: String(state.best)
					},
					COUNTING_STATE_TTL_SECONDS
				);
				if (saved === false) throw new Error('Redis did not save the counting state');
				if (this.dirty.get(guildId) === state) this.dirty.delete(guildId);
			} catch {
				// Keep dirty state so subsequent loads see the latest count and retry flushes it to Redis.
				this.scheduleRetry(guildId);
			}
		})().finally(() => this.inFlight.delete(write));
		this.inFlight.add(write);
		return write;
	}

	public async reset(guildId: string): Promise<void> {
		// Drop a scheduled flush so it can't re-create the hash, but let one already running finish first.
		this.flushScheduled.delete(guildId);
		this.clearRetryTimer(guildId);
		await Promise.allSettled([...this.inFlight]);
		this.dirty.delete(guildId);
		this.memory.delete(guildId);
		await this.deps
			.getRedisStore()
			.deleteCacheValue(countingStateKey(guildId))
			.catch(() => undefined);
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		for (const timer of this.retryTimers.values()) clearTimeout(timer);
		this.retryTimers.clear();
		// Pending saves go out first, so a message stuck on the DB cannot hold them back.
		const first = this.flushDirty();
		await Promise.allSettled([...this.chains.values()]);
		await Promise.all([first, this.flushDirty()]);
		await Promise.all([...this.inFlight]);
	}

	private flushDirty(): Promise<unknown> {
		for (const guildId of this.dirty.keys()) this.flushScheduled.add(guildId);
		return Promise.all([...this.flushScheduled].map((guildId) => this.flush(guildId)));
	}
}
