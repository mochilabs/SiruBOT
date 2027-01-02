import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WsOp } from '../ws-types/index.ts';

class MockWebSocket extends EventEmitter {
	public static readonly OPEN = 1;
	public readyState = 1;
	public send = vi.fn();
	public terminate = vi.fn();
	public close = vi.fn();
}

let latestSocket: MockWebSocket | null = null;

vi.mock('ws', () => ({
	default: class extends MockWebSocket {
		constructor() {
			super();
			latestSocket = this;
		}
	}
}));

const { ShardWebSocket } = await import('./ws.ts');

const logger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn()
};

beforeEach(() => {
	latestSocket = null;
	vi.clearAllMocks();
});

describe('ShardWebSocket.removeAllListeners', () => {
	it('op를 지정하면 해당 op 핸들러만 지우고 onClose 콜백은 유지해요', async () => {
		const ws = new ShardWebSocket({ logger, serverURL: 'ws://localhost:3001' });
		const connectPromise = ws.connect();
		latestSocket!.emit('open');
		await connectPromise;

		const hello = vi.fn();
		const onClose = vi.fn();
		ws.on(WsOp.HELLO, hello);
		ws.onClose(onClose);

		ws.removeAllListeners(WsOp.HELLO);
		latestSocket!.emit(
			'message',
			Buffer.from(JSON.stringify({ op: WsOp.HELLO, payload: { shardCount: 1, shardsPerProcess: 1, heartbeatInterval: 30_000 } }))
		);
		expect(hello).not.toHaveBeenCalled();

		latestSocket!.emit('close', 1006, Buffer.from('drop'));
		expect(onClose).toHaveBeenCalledWith(1006, 'drop');
	});

	it('인자 없이 호출하면 op 핸들러와 onClose 콜백을 모두 비워요', async () => {
		const ws = new ShardWebSocket({ logger, serverURL: 'ws://localhost:3001' });
		const connectPromise = ws.connect();
		latestSocket!.emit('open');
		await connectPromise;

		const onClose = vi.fn();
		ws.onClose(onClose);
		ws.removeAllListeners();

		latestSocket!.emit('close', 1006, Buffer.from('drop'));
		expect(onClose).not.toHaveBeenCalled();
	});
});
