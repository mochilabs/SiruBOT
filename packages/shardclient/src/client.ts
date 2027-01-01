import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { ILogger } from './types/logger.ts';
import { ShardWebSocket } from './core/ws.ts';
import { NoShardsAvailableError } from './errors/NoShardsAvailableError.ts';
import { ShardIdentifyRejectedError } from './errors/ShardIdentifyRejectedError.ts';
import {
	DEFAULT_SHARD_SELF_STOP_MS,
	MAX_SHARD_SELF_STOP_MS,
	MIN_SHARD_SELF_STOP_MS,
	SHARDS_RELEASED_CLOSE_CODE,
	WsOp,
	type ShardStatsPayload,
	type ShardStatusPayload
} from './ws-types/index.ts';

const DEFAULT_HEARTBEAT_MS = 30_000;
const HEARTBEATS_PER_SELF_STOP = 6;
const STATS_INTERVAL_MS = 60_000;
const IDENTIFY_ACK_TIMEOUT_MS = 10_000;
const IDENTIFY_RETRY_BASE_MS = 1_000;
const IDENTIFY_RETRY_MAX_MS = 30_000;
const IDENTIFY_MAX_ATTEMPTS = 10;
// Short, so a manager that comes back is reached well within the self-stop time.
const RECONNECT_MAX_DELAY_MS = 10_000;
const RECONNECT_BASE_DELAY_MS = 1_000;

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Equal jitter keeps reconnecting processes from retrying in lockstep while guaranteeing at least half the cap. */
function backoffDelay(attempt: number, baseMs: number, maxMs: number): number {
	const cap = Math.min(baseMs * 2 ** Math.max(0, attempt - 1), maxMs);
	return cap / 2 + Math.random() * (cap / 2);
}

export type ShardClientOptions = {
	logger: ILogger;
	serverURL: string;
	authToken?: string;
	authKey?: string;
	/** How long the process keeps its shards without an acknowledged heartbeat before it is fenced. */
	selfStopMs?: number;
};

function resolveSelfStopMs(value: number | undefined): number {
	if (!value || !Number.isFinite(value)) return DEFAULT_SHARD_SELF_STOP_MS;
	return Math.min(MAX_SHARD_SELF_STOP_MS, Math.max(MIN_SHARD_SELF_STOP_MS, Math.trunc(value)));
}

export interface ShardIdentity {
	shardIds: number[];
	shardCount: number;
}

export class ShardClient {
	private readonly logger: ILogger;
	private readonly ws: ShardWebSocket;
	private readonly authToken: string;
	private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
	private heartbeatMs = DEFAULT_HEARTBEAT_MS;
	private statsInterval: ReturnType<typeof setInterval> | null = null;
	private identity: ShardIdentity | null = null;
	private statsCallback: (() => Omit<ShardStatsPayload, 'shardIds'>) | null = null;
	private isReconnecting = false;
	private isDestroyed = false;
	private awaitingHeartbeatAck = false;
	private heartbeatSentAt = 0;
	private readonly instanceId = randomUUID();
	private readonly selfStopMs: number;
	private fenceTimer: ReturnType<typeof setTimeout> | null = null;
	private fenceReason: string | null = null;
	private fenceCallback: ((reason: string) => void) | null = null;

	constructor(options: ShardClientOptions) {
		this.logger = options.logger;
		this.authToken = options.authToken ?? options.authKey ?? '';
		this.selfStopMs = resolveSelfStopMs(options.selfStopMs);
		this.ws = new ShardWebSocket({
			logger: options.logger,
			serverURL: options.serverURL,
			authKey: options.authKey
		});
	}

	public async identify(): Promise<ShardIdentity> {
		let attempt = 0;
		while (!this.isDestroyed) {
			try {
				return await this.connectAndIdentify({ withShardIds: false });
			} catch (error) {
				if (error instanceof NoShardsAvailableError || error instanceof ShardIdentifyRejectedError) {
					throw error;
				}

				attempt++;
				if (attempt >= IDENTIFY_MAX_ATTEMPTS) {
					throw new Error(`Failed to identify with shard manager after ${attempt} attempts: ${errorMessage(error)}`, { cause: error });
				}

				const delay = backoffDelay(attempt, IDENTIFY_RETRY_BASE_MS, IDENTIFY_RETRY_MAX_MS);
				this.logger.error(
					`Failed to identify with shard manager: ${errorMessage(error)}. Retrying in ${Math.round(delay / 1000)}s (attempt ${attempt}/${IDENTIFY_MAX_ATTEMPTS})...`
				);
				this.stopHeartbeat();
				await new Promise((resolve) => setTimeout(resolve, delay));
			}
		}
		throw new Error('ShardClient is destroyed');
	}

	private async reconnect(): Promise<void> {
		if (this.isReconnecting) return;
		this.isReconnecting = true;

		let attempt = 0;

		while (this.isReconnecting) {
			attempt++;
			const delay = backoffDelay(attempt, RECONNECT_BASE_DELAY_MS, RECONNECT_MAX_DELAY_MS);
			this.logger.info(`Reconnecting to shard manager in ${Math.round(delay)}ms (attempt ${attempt})...`);
			await new Promise((resolve) => setTimeout(resolve, delay));
			if (!this.isReconnecting) return;

			try {
				await this.connectAndIdentify({ withShardIds: true });
				this.isReconnecting = false;
				this.logger.info('Successfully re-identified with shard manager');
				return;
			} catch (error) {
				// Other rejections are retried: a half-open old connection clears itself before the fence deadline.
				if (error instanceof ShardIdentifyRejectedError && error.reason === 'invalid_token') {
					this.fence('shard manager rejected the identify token');
					return;
				}
				const cause =
					error instanceof NoShardsAvailableError
						? 'shard manager rejected the shard claim (still held by another process, or invalid IDs)'
						: errorMessage(error);
				this.logger.warn(`Reconnect attempt ${attempt} failed: ${cause}`);
			}
		}
	}

	private connectAndIdentify(options: { withShardIds: boolean }): Promise<ShardIdentity> {
		return new Promise<ShardIdentity>((resolve, reject) => {
			let settled = false;
			let identifySentAt = Date.now();
			let timeout: ReturnType<typeof setTimeout> | null = null;

			const settle = (action: () => void) => {
				if (settled) return;
				settled = true;
				if (timeout) clearTimeout(timeout);
				action();
			};

			this.ws.removeAllListeners();

			this.ws.onClose((code, reason) => {
				settle(() => {
					this.ws.removeAllListeners();
					reject(new Error(`WebSocket closed before IDENTIFY_ACK: ${code} ${reason}`));
				});
			});

			this.ws.on(WsOp.HELLO, (msg) => {
				if (settled) return;
				const hello = msg.payload;
				// Several heartbeats must fit in the self-stop time, or one lost ACK would fence before a reconnect.
				const askedMs = hello.heartbeatInterval > 0 ? hello.heartbeatInterval : DEFAULT_HEARTBEAT_MS;
				this.heartbeatMs = Math.min(askedMs, Math.floor(this.selfStopMs / HEARTBEATS_PER_SELF_STOP));
				this.logger.info(
					`Received HELLO: ${hello.shardCount} shards, ${hello.shardsPerProcess}/process, heartbeat ${hello.heartbeatInterval}ms`
				);

				identifySentAt = Date.now();
				this.ws.send({
					op: WsOp.IDENTIFY,
					payload: {
						token: this.authToken,
						...(options.withShardIds && { shardIds: this.identity?.shardIds }),
						hostname: hostname(),
						instanceId: this.instanceId,
						selfStopMs: this.selfStopMs
					}
				});
			});

			this.ws.on(WsOp.HEARTBEAT_ACK, () => {
				if (!this.awaitingHeartbeatAck) return;
				this.awaitingHeartbeatAck = false;
				this.armFence(this.heartbeatSentAt);
			});

			this.ws.on(WsOp.IDENTIFY_ACK, (msg) => {
				if (settled) return;
				const ack = msg.payload;

				if (ack.shardIds.length === 0) {
					settle(() => {
						this.ws.removeAllListeners();
						if (ack.reason && ack.reason !== 'no_shards') reject(new ShardIdentifyRejectedError(ack.reason));
						else reject(new NoShardsAvailableError());
					});
					return;
				}

				const identity: ShardIdentity = {
					shardIds: ack.shardIds,
					shardCount: ack.shardCount
				};
				this.identity = identity;

				this.logger.info(`${options.withShardIds ? 'Re-identified' : 'Identified'}: shards [${ack.shardIds.join(', ')}] / ${ack.shardCount}`);

				this.startHeartbeat();
				this.armFence(identifySentAt);

				this.ws.onClose((_code, reason) => {
					this.logger.warn(`Shard manager disconnected (${reason}). Will reconnect...`);
					this.stopHeartbeat();
					void this.reconnect();
				});

				settle(() => resolve(identity));
			});

			// Connect only after the handlers exist: HELLO can arrive together with the upgrade response.
			this.ws.connect().then(
				() => {
					if (settled) return;
					timeout = setTimeout(() => {
						settle(() => {
							this.ws.removeAllListeners();

							this.ws.onClose((code, reason) => {
								settle(() => {
									this.ws.removeAllListeners();
									reject(new Error(`WebSocket closed before IDENTIFY_ACK: ${code} ${reason}`));
								});
							});
							reject(new Error('IDENTIFY_ACK timeout (10s)'));
						});
					}, IDENTIFY_ACK_TIMEOUT_MS);
				},
				(error: unknown) => settle(() => reject(error))
			);
		});
	}

	/** Called once when this process may no longer run its shards and must shut down. */
	public onFenced(callback: (reason: string) => void): void {
		this.fenceCallback = callback;
		if (this.fenceReason) callback(this.fenceReason);
	}

	public isFenced(): boolean {
		return this.fenceReason !== null;
	}

	/** `provenAt` is when the last message the manager answered was sent, so it is never later than the manager's own record. */
	private armFence(provenAt: number): void {
		this.clearFence();
		if (this.isDestroyed || this.fenceReason) return;
		this.fenceTimer = setTimeout(
			() => this.fence(`no answer from the shard manager for ${this.selfStopMs}ms`),
			Math.max(0, provenAt + this.selfStopMs - Date.now())
		);
	}

	private clearFence(): void {
		if (this.fenceTimer) {
			clearTimeout(this.fenceTimer);
			this.fenceTimer = null;
		}
	}

	private fence(reason: string): void {
		if (this.isDestroyed || this.fenceReason) return;
		this.fenceReason = reason;
		this.isReconnecting = false;
		this.clearFence();
		this.stopHeartbeat();
		this.stopStatsReporter();
		this.ws.abort();
		this.logger.error(`Lost ownership of shards: ${reason}`);
		this.fenceCallback?.(reason);
	}

	public reportStatus(status: ShardStatusPayload['status'], shardId?: number): void {
		if (!this.identity) return;

		this.ws.send({
			op: WsOp.SHARD_STATUS,
			payload: {
				status,
				shardIds: shardId === undefined ? this.identity.shardIds : [shardId]
			}
		});
	}

	public onStats(callback: () => Omit<ShardStatsPayload, 'shardIds'>): void {
		this.statsCallback = callback;
		this.startStatsReporter();
	}

	public getIdentity(): ShardIdentity | null {
		return this.identity;
	}

	/** 게이트웨이를 닫은 뒤 이 프로세스가 내놓을 수 있는 샤드. 소유권을 잃었으면 없어요. */
	public getReleasableShards(): { instanceId: string; shardIds: number[] } | null {
		if (!this.identity || this.fenceReason) return null;
		return { instanceId: this.instanceId, shardIds: this.identity.shardIds };
	}

	private startHeartbeat(): void {
		this.stopHeartbeat();
		this.awaitingHeartbeatAck = false;
		this.heartbeatInterval = setInterval(() => {
			// A missed ACK means the socket is half-open: the server may reclaim our shards and hand
			// them to another process while we still think we own them. Force the close -> reconnect path.
			if (this.awaitingHeartbeatAck) {
				this.logger.warn('HEARTBEAT_ACK not received within one interval. Terminating connection to force reconnect...');
				this.awaitingHeartbeatAck = false;
				this.ws.terminate();
				return;
			}
			this.awaitingHeartbeatAck = true;
			this.heartbeatSentAt = Date.now();
			this.ws.send({
				op: WsOp.HEARTBEAT,
				payload: { timestamp: this.heartbeatSentAt }
			});
		}, this.heartbeatMs);
	}

	private stopHeartbeat(): void {
		if (this.heartbeatInterval) {
			clearInterval(this.heartbeatInterval);
			this.heartbeatInterval = null;
		}
	}

	private stopStatsReporter(): void {
		if (this.statsInterval) {
			clearInterval(this.statsInterval);
			this.statsInterval = null;
		}
	}

	private startStatsReporter(): void {
		this.stopStatsReporter();
		this.statsInterval = setInterval(() => {
			if (!this.identity || !this.statsCallback) return;

			const stats = this.statsCallback();
			this.ws.send({
				op: WsOp.SHARD_STATS,
				payload: {
					shardIds: this.identity.shardIds,
					...stats
				}
			});
		}, STATS_INTERVAL_MS);
	}

	public destroy(): void {
		this.isDestroyed = true;
		this.isReconnecting = false;
		this.clearFence();
		this.stopHeartbeat();
		this.stopStatsReporter();
		// A fenced client already dropped its socket; the manager then waits out the handover time.
		if (!this.fenceReason) this.ws.destroy(SHARDS_RELEASED_CLOSE_CODE);
	}
}
