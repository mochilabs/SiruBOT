import { createClient, type RedisClientType } from '@redis/client';
import { BoundedMap } from '@sirubot/utils/boundedMap';
import { getLogger } from './logger.ts';

const logger = getLogger('cache');

const MAX_KEYS = 50_000;
const CARDINALITY_RESET_MS = 60 * 60 * 1000;

export class SharedCache {
	private readonly memory = new BoundedMap<string, { value: string; expiresAt: number }>(MAX_KEYS);
	private client: RedisClientType | null = null;
	private memoryHits = 0;
	private redisHits = 0;
	private misses = 0;
	private keyCardinality = new Set<string>();
	private cardinalityTimer: ReturnType<typeof setInterval> | null = null;

	public async connect(url: string | undefined): Promise<void> {
		this.startCardinalityTimer();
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
			// Connect in background so slow Redis does not block startup.
			logger.info('Connecting to Redis in background (memory fallback until ready)');
			void client.connect().catch((error) => {
				logger.warn('Redis connect failed, using in-memory cache:', String(error));
				if (this.client === client) this.client = null;
			});
		} catch (error) {
			logger.warn('Redis connect failed, using in-memory cache:', String(error));
			this.client = null;
		}
	}

	public async disconnect(): Promise<void> {
		this.memory.clear();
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

	public async acquireLock(key: string, ttlSeconds: number): Promise<boolean> {
		if (this.client?.isReady) {
			try {
				const result = await this.client.set(key, '1', {
					NX: true,
					EX: ttlSeconds
				});
				return result === 'OK';
			} catch {
				return true;
			}
		}
		return true;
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
