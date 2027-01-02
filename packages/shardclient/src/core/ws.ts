import WebSocket from 'ws';
import { type ILogger } from '../types/logger.ts';
import { type ParsedWsMessage, type WsMessage, WsMessageSchema, type WsOp } from '../ws-types/index.ts';

export type WebsocketOptions = {
	logger: ILogger;
	serverURL: string;
	authKey?: string;
};

const CONNECT_TIMEOUT_MS = 10_000;

export type WsEventHandler<Op extends WsOp = WsOp> = (message: Extract<ParsedWsMessage, { op: Op }>) => void;

export class ShardWebSocket {
	private ws: WebSocket | null = null;
	private readonly serverURL: string;
	private readonly logger: ILogger;
	private readonly authKey?: string;
	private handlers: Map<WsOp, Array<(message: ParsedWsMessage) => void>> = new Map();
	private isDestroyed = false;
	private onCloseCallback: ((code: number, reason: string) => void) | null = null;

	constructor(options: WebsocketOptions) {
		this.logger = options.logger;
		this.serverURL = options.serverURL;
		this.authKey = options.authKey;
	}

	public connect(): Promise<void> {
		return new Promise((resolve, reject) => {
			if (this.isDestroyed) {
				reject(new Error('WebSocket is destroyed'));
				return;
			}

			if (this.ws) {
				try {
					this.ws.removeAllListeners();
					this.ws.on('error', () => {}); // swallow trailing errors so they don't surface as unhandled
					this.ws.terminate();
				} catch {}
				this.ws = null;
			}

			try {
				const options: WebSocket.ClientOptions = {};
				if (this.authKey) {
					options.headers = { Authorization: this.authKey };
				}
				const socket = new WebSocket(this.serverURL, options);
				this.ws = socket;

				// close without error, or silence, before open would leave this promise pending forever.
				let opened = false;
				let settled = false;
				let connectTimeout: ReturnType<typeof setTimeout> | null = null;
				const settle = (action: () => void) => {
					if (settled) return;
					settled = true;
					if (connectTimeout) clearTimeout(connectTimeout);
					action();
				};

				connectTimeout = setTimeout(() => {
					settle(() => {
						socket.removeAllListeners();
						socket.on('error', () => {});
						reject(new Error(`WebSocket connect timeout (${CONNECT_TIMEOUT_MS / 1000}s)`));
						socket.terminate();
					});
				}, CONNECT_TIMEOUT_MS);

				socket.on('open', () => {
					opened = true;
					settle(() => {
						this.logger.info(`Connected to shard manager: ${this.serverURL}`);
						resolve();
					});
				});

				socket.on('message', (data) => {
					try {
						const parsed: unknown = JSON.parse(data.toString());
						const message = WsMessageSchema.parse(parsed);
						this.emit(message.op, message);
					} catch (error) {
						this.logger.error('Failed to parse/validate message:', error);
					}
				});

				socket.on('close', (code, reason) => {
					const reasonStr = reason.toString();
					this.logger.warn(`WebSocket closed: ${code} ${reasonStr}`);
					if (!opened) settle(() => reject(new Error(`WebSocket closed before open: ${code} ${reasonStr}`)));
					if (opened && this.onCloseCallback) {
						this.onCloseCallback(code, reasonStr);
					}
				});

				socket.on('error', (error) => {
					this.logger.error('WebSocket error:', error);
					settle(() => reject(error));
				});
			} catch (error) {
				reject(error);
			}
		});
	}

	public onClose(callback: (code: number, reason: string) => void): void {
		this.onCloseCallback = callback;
	}

	public send<T>(message: WsMessage<T>): void {
		if (this.ws?.readyState === WebSocket.OPEN) {
			this.ws.send(JSON.stringify(message));
		} else {
			this.logger.warn('WebSocket not connected, cannot send message');
		}
	}

	public terminate(): void {
		this.ws?.terminate();
	}

	public on<Op extends WsOp>(op: Op, handler: WsEventHandler<Op>): void {
		const handlers = this.handlers.get(op) || [];
		handlers.push(handler as (message: ParsedWsMessage) => void);
		this.handlers.set(op, handlers);
	}

	public removeAllListeners(op?: WsOp): void {
		if (op) {
			this.handlers.delete(op);
		} else {
			this.handlers.clear();
			this.onCloseCallback = null;
		}
	}

	private emit(op: WsOp, message: ParsedWsMessage): void {
		const handlers = this.handlers.get(op);
		if (handlers) {
			for (const handler of handlers) {
				handler(message);
			}
		}
	}

	/** Drops the connection without a close frame, so the server cannot take it as a release. */
	public abort(): void {
		this.isDestroyed = true;
		this.onCloseCallback = null;
		if (this.ws) {
			this.ws.removeAllListeners();
			this.ws.on('error', () => {});
			this.ws.terminate();
		}
		this.handlers.clear();
	}

	public destroy(code?: number): void {
		this.isDestroyed = true;
		this.onCloseCallback = null;
		if (this.ws) {
			this.ws.removeAllListeners();
			this.ws.on('error', () => {});
			this.ws.close(code);
		}
		this.handlers.clear();
	}
}
