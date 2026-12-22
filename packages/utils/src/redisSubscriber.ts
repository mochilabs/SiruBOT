import { createClient, type RedisClientType } from '@redis/client';

export interface RedisSubscriberLogger {
	info(msg: string): void;
	warn(msg: string): void;
	error(msg: string): void;
	debug(msg: string): void;
}

export interface RedisSubscriberBinding {
	channel: string;
	pattern?: boolean;
	onMessage: (raw: string, channel?: string) => void;
}

export interface ManagedRedisSubscriberOptions {
	name: string;
	url: string;
	logger: RedisSubscriberLogger;
	bindings: RedisSubscriberBinding[];
	createClient?: () => RedisClientType | null;
	reconnectDelayMs?: number;
	reconnectMaxDelayMs?: number;
	startTimeoutMs?: number;
}

// Longer than node-redis's own connect timeout (5 s).
const STOP_TIMEOUT_MS = 6_000;

interface Attempt {
	client: RedisClientType | null;
	socketOpen: boolean;
	done: Promise<void>;
}

async function settleWithin(promise: Promise<void>, ms: number): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	await Promise.race([promise, new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)))]);
	clearTimeout(timer);
}

// Dedicated subscriber connection; call stop() before disconnecting the main Redis store.
export class ManagedRedisSubscriber {
	private subscriber: RedisClientType | null = null;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private attempts = 0;
	private stopped = false;
	private attempt: Attempt | null = null;
	private readonly baseDelay: number;
	private readonly maxDelay: number;

	public constructor(private readonly options: ManagedRedisSubscriberOptions) {
		this.baseDelay = options.reconnectDelayMs ?? 1_000;
		this.maxDelay = options.reconnectMaxDelayMs ?? 5_000;
	}

	public get isSubscribed(): boolean {
		return this.subscriber !== null;
	}

	// Waits for the first attempt only for a bounded time, so an unreachable Redis never blocks startup.
	public async start(): Promise<void> {
		this.stopped = false;
		await settleWithin(this.beginAttempt(), this.options.startTimeoutMs ?? 2_000);
	}

	private beginAttempt(): Promise<void> {
		const attempt: Attempt = { client: null, socketOpen: false, done: Promise.resolve() };
		this.attempt = attempt;
		attempt.done = this.connectOnce(attempt).finally(() => {
			if (this.attempt === attempt) this.attempt = null;
		});
		return attempt.done;
	}

	// Until the first 'ready', connect() must fail instead of retrying forever: a pending one cannot be cancelled cleanly.
	private createDefaultClient(): RedisClientType {
		let wasReady = false;
		const client = createClient({
			url: this.options.url,
			socket: { reconnectStrategy: (retries) => (wasReady && !this.stopped ? Math.min(2 ** retries * 50, 2_000) : false) }
		}) as RedisClientType;
		client.on('ready', () => (wasReady = true));
		return client;
	}

	private async connectOnce(attempt: Attempt): Promise<void> {
		if (this.stopped) return;
		const previous = this.subscriber;
		let client: RedisClientType | null = null;
		try {
			client = this.options.createClient?.() ?? this.createDefaultClient();
			const connecting = client;
			attempt.client = connecting;
			connecting.on('connect', () => (attempt.socketOpen = true));
			connecting.on('error', (error) => this.options.logger.warn(`${this.options.name} 구독 오류: ${error.message}`));
			// node-redis does not auto-reconnect after 'end'.
			connecting.on('end', () => {
				if (this.subscriber === connecting) {
					this.subscriber = null;
					void this.scheduleReconnect();
				}
			});

			await connecting.connect();
			for (const binding of this.options.bindings) {
				if (binding.pattern) {
					await connecting.pSubscribe(binding.channel, (raw, channel) => binding.onMessage(raw, channel));
				} else {
					await connecting.subscribe(binding.channel, (raw, channel) => binding.onMessage(raw, channel));
				}
			}

			if (this.stopped) {
				await connecting.quit().catch(() => undefined);
				return;
			}
			this.subscriber = connecting;
			this.attempts = 0;
			this.options.logger.info(`${this.options.name} 구독 시작: ${this.options.bindings.map((b) => b.channel).join(', ')}`);
		} catch (error) {
			this.subscriber = this.subscriber === previous ? null : this.subscriber;
			this.options.logger.warn(`${this.options.name} 구독 실패, 재연결 예약: ${error instanceof Error ? error.message : String(error)}`);
			if (client && client !== this.subscriber && client.isOpen) {
				client.destroy();
			}
			await this.scheduleReconnect();
		} finally {
			if (previous && previous !== this.subscriber) {
				await previous.quit().catch(() => undefined);
			}
		}
	}

	private scheduleReconnect(): void {
		if (this.stopped || this.reconnectTimer) return;
		const delay = Math.min(this.baseDelay * 2 ** this.attempts, this.maxDelay);
		this.attempts++;
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = null;
			void this.beginAttempt();
		}, delay);
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		const attempt = this.attempt;
		if (attempt) {
			// destroy() before the socket is open would leave it connecting, so let that attempt finish first.
			if (attempt.socketOpen && attempt.client?.isOpen) attempt.client.destroy();
			await settleWithin(attempt.done, STOP_TIMEOUT_MS);
			if (this.attempt === attempt && attempt.client?.isOpen) attempt.client.destroy();
		}
		const client = this.subscriber;
		this.subscriber = null;
		if (!client) return;
		if (client.isReady === false) {
			if (client.isOpen) client.destroy();
			return;
		}
		for (const binding of this.options.bindings) {
			const unsub = binding.pattern ? client.pUnsubscribe(binding.channel) : client.unsubscribe(binding.channel);
			await unsub.catch(() => undefined);
		}
		await client.quit().catch(() => undefined);
	}
}
