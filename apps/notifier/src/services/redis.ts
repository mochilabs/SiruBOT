import { randomUUID } from 'node:crypto';
import { createClient, type RedisClientType } from '@redis/client';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('redis');

const RELEASE_LOCK_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  end
  return 0
`;

const EXTEND_LOCK_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('expire', KEYS[1], ARGV[2])
  end
  return 0
`;

export class NotifierRedis {
	private client: RedisClientType | null = null;
	private readonly memory = new Map<string, { value: string; expiresAt: number }>();

	public async connect(url: string | undefined): Promise<void> {
		if (!url) {
			logger.warn('REDIS_URL이 없어요. 메모리 폴백으로 동작해요 (단일 인스턴스만 지원).');
			return;
		}
		try {
			const client = createClient({ url });
			client.on('error', (error) => logger.error('redis 오류, 메모리 폴백으로 전환:', String(error)));
			this.client = client;
			logger.info('Redis 백그라운드 연결 중 (준비 전까지 메모리 폴백)');
			void client.connect().catch((error) => {
				logger.warn('Redis 연결 실패, 메모리 폴백 유지:', String(error));
				if (this.client === client) this.client = null;
			});
		} catch (error) {
			logger.warn('Redis 연결 실패, 메모리 폴백 유지:', String(error));
			this.client = null;
		}
	}

	public async disconnect(): Promise<void> {
		this.memory.clear();
		if (this.client) {
			const client = this.client;
			this.client = null;
			if (client.isReady) {
				await client.close().catch(() => null);
			} else if (client.isOpen) {
				client.destroy();
			}
		}
	}

	public getClient(): RedisClientType | null {
		return this.client?.isReady ? this.client : null;
	}

	public async get(key: string): Promise<string | null> {
		if (this.client?.isReady) {
			try {
				return await this.client.get(key);
			} catch {}
		}
		const entry = this.memory.get(key);
		if (!entry) return null;
		if (entry.expiresAt < Date.now()) {
			this.memory.delete(key);
			return null;
		}
		return entry.value;
	}

	public async set(key: string, value: string, ttlSeconds: number): Promise<void> {
		if (this.client?.isReady) {
			try {
				await this.client.set(key, value, { EX: ttlSeconds });
				return;
			} catch {}
		}
		this.memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
	}

	public async del(key: string): Promise<void> {
		if (this.client?.isReady) {
			try {
				await this.client.del(key);
				return;
			} catch {}
		}
		this.memory.delete(key);
	}

	public async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
		if (this.client?.isReady) {
			try {
				const [count] = await this.client.multi().incr(key).expire(key, ttlSeconds, 'NX').exec();
				return Number(count);
			} catch {}
		}
		const entry = this.memory.get(key);
		const now = Date.now();
		if (!entry || entry.expiresAt < now) {
			this.memory.set(key, { value: '1', expiresAt: now + ttlSeconds * 1000 });
			return 1;
		}
		const next = Number(entry.value) + 1;
		this.memory.set(key, { value: String(next), expiresAt: entry.expiresAt });
		return next;
	}

	public async acquireLock(key: string, ttlSeconds: number): Promise<string | null> {
		const token = randomUUID();
		if (this.client?.isReady) {
			try {
				const result = await this.client.set(key, token, { NX: true, EX: ttlSeconds });
				return result === 'OK' ? token : null;
			} catch {}
		}
		// Redis 없이도 단일 인스턴스에서는 폴러가 겹치지 않게 메모리 락으로 폴백해요.
		const now = Date.now();
		const entry = this.memory.get(key);
		if (entry && entry.expiresAt > now) return null;
		this.memory.set(key, { value: token, expiresAt: now + ttlSeconds * 1000 });
		return token;
	}

	public async extendLock(key: string, token: string, ttlSeconds: number): Promise<boolean> {
		if (this.client?.isReady) {
			try {
				const result = await this.client.eval(EXTEND_LOCK_SCRIPT, { keys: [key], arguments: [token, String(ttlSeconds)] });
				return Number(result) === 1;
			} catch {
				return false;
			}
		}
		const now = Date.now();
		const entry = this.memory.get(key);
		if (!entry || entry.value !== token || entry.expiresAt <= now) return false;
		this.memory.set(key, { value: token, expiresAt: now + ttlSeconds * 1000 });
		return true;
	}

	public async releaseLock(key: string, token: string): Promise<void> {
		if (this.client?.isReady) {
			try {
				await this.client.eval(RELEASE_LOCK_SCRIPT, { keys: [key], arguments: [token] });
				return;
			} catch {}
		}
		const entry = this.memory.get(key);
		if (entry?.value === token) this.memory.delete(key);
	}
}
