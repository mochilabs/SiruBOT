import { createClient, type RedisClientType } from '@redis/client';
import { BoundedMap } from '@sirubot/utils/boundedMap';
import { getLogger } from './logger.ts';

const logger = getLogger('cache');

const MAX_KEYS = 50_000;
const CARDINALITY_RESET_MS = 60 * 60 * 1000;
const CONNECT_WAIT_MS = 2_000;
const RELEASE_LOCK_SCRIPT = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

export interface AcquireLockOptions {
	failClosedWhenConfigured?: boolean;
}

export class SharedCache {
	private readonly memory = new BoundedMap<string, { value: string; expiresAt: number }>(MAX_KEYS);
	private readonly lockTokens = new Map<string, string>();
	private client: RedisClientType | null = null;
	private redisConfigured = false;
	private memoryHits = 0;
	private redisHits = 0;
	private misses = 0;
	private keyCardinality = new Set<string>();
	private cardinalityTimer: ReturnType<typeof setInterval> | null = null;

	public async connect(url: string | undefined, waitMs = CONNECT_WAIT_MS): Promise<void> {
		this.startCardinalityTimer();
		this.redisConfigured = Boolean(url);
		if (!url) {
			logger.warn('REDIS_URL is not set, using in-memory cache (single replica only)');
			return;
		}
		try {
			const client = createClient({ url });
			client.on('error', (error) => logger.error('redis error, falling back to memory:', String(error)));
			client.once('ready', () => {
				// Ignore late ready event if disconnect() already replaced this client.
				if (this.client !== client) return;
				logger.info('Connected to Redis');
			});
			this.client = client;
			// Bound initial connect wait so startup does not hang on dead Redis, while letting slow Redis finish in background.
			logger.info('Connecting to Redis (memory fallback if not ready in time)');
			const connected = client.connect().then(
				() => true,
				(error) => {
					logger.warn('Redis connect failed, using in-memory cache:', String(error));
					if (this.client === client) this.client = null;
					return false;
				}
			);
			let timer: ReturnType<typeof setTimeout> | undefined;
			const timedOut = new Promise<boolean>((resolve) => {
				timer = setTimeout(() => resolve(false), waitMs);
				timer.unref?.();
			});
			try {
				await Promise.race([connected, timedOut]);
			} finally {
				clearTimeout(timer);
			}
		} catch (error) {
			logger.warn('Redis connect failed, using in-memory cache:', String(error));
			this.client = null;
		}
	}

	public async disconnect(): Promise<void> {
		this.memory.clear();
		this.lockTokens.clear();
		this.redisConfigured = false;
		this.stopCardinalityTimer();
		if (this.client) {
			const client = this.client;
			this.client = null;
			if (client.isReady) {
				await client.close().catch(() => null);
			} else if (client.isOpen) {
				// Destroy socket immediately when not ready; close() can hang mid-connect.
				client.destroy();
			}
		}
	}

	private startCardinalityTimer(): void {
		if (this.cardinalityTimer) return;
		this.cardinalityTimer = setInterval(() => {
			this.keyCardinality.clear();
		}, CARDINALITY_RESET_MS);
		this.cardinalityTimer.unref();
	}

	private stopCardinalityTimer(): void {
		if (this.cardinalityTimer) {
			clearInterval(this.cardinalityTimer);
			this.cardinalityTimer = null;
		}
	}

	private admissionGate(key: string): boolean {
		const isNew = !this.keyCardinality.has(key);
		if (isNew && this.keyCardinality.size >= MAX_KEYS) {
			logger.warn('Cache key cardinality limit reached: refusing new cache keys');
			return false;
		}
		this.keyCardinality.add(key);
		return true;
	}

	public get connected(): boolean {
		return this.client?.isReady === true;
	}

	public getClient(): RedisClientType | null {
		return this.client?.isReady ? this.client : null;
	}

	public async get(key: string): Promise<string | null> {
		// Require isReady; commands issued while only isOpen queue indefinitely.
		if (this.client?.isReady) {
			try {
				const value = await this.client.get(key);
				if (value != null) this.redisHits++;
				else this.misses++;
				return value;
			} catch {}
		}
		const entry = this.memory.get(key);
		if (!entry) {
			this.misses++;
			return null;
		}
		if (entry.expiresAt < Date.now()) {
			this.memory.delete(key);
			this.misses++;
			return null;
		}
		this.memoryHits++;
		return entry.value;
	}

	public async set(key: string, value: string, ttlSeconds: number): Promise<void> {
		if (this.client?.isReady) {
			try {
				await this.client.set(key, value, { EX: ttlSeconds });
				return;
			} catch {}
		}
		// The cardinality gate bounds the in-memory fallback only; dropping Redis writes would silently disable caching.
		if (!this.admissionGate(key)) return;
		if (this.memory.size >= MAX_KEYS) {
			const now = Date.now();
			for (const [k, entry] of this.memory) {
				if (entry.expiresAt < now) this.memory.delete(k);
				if (this.memory.size < MAX_KEYS) break;
			}
			if (this.memory.size >= MAX_KEYS) {
				const oldest = this.memory.keys().next().value;
				if (oldest !== undefined) this.memory.delete(oldest);
			}
		}
		this.memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
	}

	public async acquireLock(key: string, ttlSeconds: number, options?: AcquireLockOptions): Promise<boolean> {
		if (this.client?.isReady) {
			const token = crypto.randomUUID();
			try {
				const result = await this.client.set(key, token, {
					NX: true,
					EX: ttlSeconds
				});
				if (result === 'OK') {
					this.lockTokens.set(key, token);
					return true;
				}
				return false;
			} catch {
				return !options?.failClosedWhenConfigured;
			}
		}
		if (options?.failClosedWhenConfigured && (this.redisConfigured || this.client !== null)) {
			return false;
		}
		return true;
	}

	public async releaseLock(key: string): Promise<void> {
		const token = this.lockTokens.get(key);
		this.lockTokens.delete(key);
		if (!token || !this.client?.isReady) return;
		try {
			await this.client.eval(RELEASE_LOCK_SCRIPT, { keys: [key], arguments: [token] });
		} catch {}
	}

	public stats(): {
		redis: boolean;
		redisHits: number;
		memoryHits: number;
		misses: number;
	} {
		return {
			redis: this.connected,
			redisHits: this.redisHits,
			memoryHits: this.memoryHits,
			misses: this.misses
		};
	}
}

export const sharedCache = new SharedCache();
