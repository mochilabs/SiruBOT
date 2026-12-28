import { createClient, type RedisClientType } from '@redis/client';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('redis');

const CONNECT_WAIT_MS = 3_000;

export class LedgerRedisConnection {
	private readonly client: RedisClientType;

	constructor(url: string) {
		// 끊긴 동안 쌓인 명령이 나중에 실행되면 이미 바뀐 할당을 덮어쓸 수 있어요.
		this.client = createClient({ url, disableOfflineQueue: true }) as RedisClientType;
		this.client.on('error', (error) => logger.error(`Redis error: ${String(error)}`));
	}

	/** Redis가 늦어도 매니저는 떠야 하므로 잠깐만 기다리고, 연결은 뒤에서 계속 시도해요. */
	public async connect(): Promise<void> {
		const connecting = this.client.connect().catch((error) => logger.warn(`Redis connect failed: ${String(error)}`));
		let timer: ReturnType<typeof setTimeout> | undefined;
		await Promise.race([connecting, new Promise((resolve) => (timer = setTimeout(resolve, CONNECT_WAIT_MS)))]);
		clearTimeout(timer);
	}

	public getClient(): RedisClientType | null {
		return this.client.isReady ? this.client : null;
	}

	public async disconnect(): Promise<void> {
		if (this.client.isReady) await this.client.close().catch(() => null);
		else if (this.client.isOpen) this.client.destroy();
	}
}
