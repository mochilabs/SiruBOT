import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ShardClient } from './client.ts';
import { NoShardsAvailableError } from './errors/NoShardsAvailableError.ts';
import { ShardIdentifyRejectedError } from './errors/ShardIdentifyRejectedError.ts';
import type { ILogger } from './types/logger.ts';
import { DEFAULT_SHARD_SELF_STOP_MS, SHARDS_RELEASED_CLOSE_CODE, WsOp } from './ws-types/index.ts';

type Handler = (message: { op: string; payload: unknown }) => void;

type LogLevel = 'info' | 'warn' | 'error';

const wsState = vi.hoisted(() => ({
	handlers: new Map<string, Handler[]>(),
	closeCallback: null as ((code: number, reason: string) => void) | null,
	connectCalls: 0,
	connectFailures: 0,
	terminated: 0,
	aborted: 0,
	destroyCodes: [] as Array<number | undefined>,
	sent: [] as Array<{ op: string; payload: unknown }>
}));

vi.mock('./core/ws.ts', () => ({
	ShardWebSocket: class FakeShardWebSocket {
		constructor(_options: unknown) {}

		connect(): Promise<void> {
			wsState.connectCalls += 1;
			if (wsState.connectFailures > 0) {
				wsState.connectFailures -= 1;
				return Promise.reject(new Error('connect boom'));
			}
			return Promise.resolve();
		}

		on(op: string, handler: Handler): void {
			const list = wsState.handlers.get(op) ?? [];
			list.push(handler);
			wsState.handlers.set(op, list);
		}

		send(message: { op: string; payload: unknown }): void {
			wsState.sent.push(message);
		}

		removeAllListeners(op?: string): void {
			if (op) {
				wsState.handlers.delete(op);
			} else {
				wsState.handlers.clear();
				wsState.closeCallback = null;
			}
		}

		onClose(callback: (code: number, reason: string) => void): void {
			wsState.closeCallback = callback;
		}

		terminate(): void {
			wsState.terminated += 1;
			wsState.closeCallback?.(1006, 'terminated');
		}

		abort(): void {
			wsState.aborted += 1;
			wsState.closeCallback = null;
			wsState.handlers.clear();
		}

		destroy(code?: number): void {
			wsState.destroyCodes.push(code);
			wsState.handlers.clear();
			wsState.closeCallback = null;
		}
	}
}));

const HELLO = { shardCount: 4, shardsPerProcess: 2, heartbeatInterval: 30_000 };

function emit(op: WsOp, payload: unknown): void {
	for (const handler of wsState.handlers.get(op) ?? []) handler({ op, payload });
}

async function flush(): Promise<void> {
	for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

let logCalls: Array<{ level: LogLevel; args: readonly unknown[] }>;
let logger: ILogger;
let client: ShardClient | undefined;

function hasLog(level: LogLevel, needle: string): boolean {
	return logCalls.some((call) => call.level === level && String(call.args[0]).includes(needle));
}

function makeClient(): ShardClient {
	client = new ShardClient({ logger, serverURL: 'ws://localhost:3001' });
	return client;
}

beforeEach(() => {
	wsState.handlers.clear();
	wsState.closeCallback = null;
	wsState.connectCalls = 0;
	wsState.connectFailures = 0;
	wsState.terminated = 0;
	wsState.aborted = 0;
	wsState.destroyCodes.length = 0;
	wsState.sent.length = 0;
	logCalls = [];
	logger = {
		info: (...args) => logCalls.push({ level: 'info', args }),
		warn: (...args) => logCalls.push({ level: 'warn', args }),
		error: (...args) => logCalls.push({ level: 'error', args })
	};
	client = undefined;
});

afterEach(() => {
	client?.destroy();
	client = undefined;
	vi.useRealTimers();
});

describe('ShardClient.identify', () => {
	it('HELLO → IDENTIFY → IDENTIFY_ACK 핸드셰이크를 마치면 할당 샤드로 identity를 돌려줘요', async () => {
		const instance = makeClient();
		const promise = instance.identify();
		await flush();

		emit(WsOp.HELLO, HELLO);
		expect(wsState.sent.some((message) => message.op === WsOp.IDENTIFY)).toBe(true);

		emit(WsOp.IDENTIFY_ACK, { shardIds: [0, 1], shardCount: 4 });
		await expect(promise).resolves.toEqual({ shardIds: [0, 1], shardCount: 4 });
		expect(instance.getIdentity()).toEqual({ shardIds: [0, 1], shardCount: 4 });
	});

	it('할당 샤드가 비면 NoShardsAvailableError로 재시도 없이 끝나요', async () => {
		vi.useFakeTimers();
		const instance = makeClient();
		const promise = instance.identify();
		await flush();

		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [], shardCount: 0 });
		await expect(promise).rejects.toBeInstanceOf(NoShardsAvailableError);

		await vi.advanceTimersByTimeAsync(60_000);
		expect(wsState.connectCalls).toBe(1);
		expect(logCalls.filter((call) => call.level === 'error')).toHaveLength(0);
	});

	it('연결 실패는 백오프 한 번 뒤 재시도해요', async () => {
		vi.useFakeTimers();
		wsState.connectFailures = 1;
		const instance = makeClient();
		const promise = instance.identify();

		await vi.advanceTimersByTimeAsync(1_000);
		await flush();
		expect(wsState.connectCalls).toBe(2);
		expect(hasLog('error', 'attempt 1/10')).toBe(true);

		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [3], shardCount: 4 });
		await expect(promise).resolves.toEqual({ shardIds: [3], shardCount: 4 });
	});

	it('인증 거절은 재시도하지 않고 즉시 실패해요', async () => {
		const instance = makeClient();
		const promise = instance.identify();
		await flush();

		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [], shardCount: 0, reason: 'invalid_token' });

		await expect(promise).rejects.toBeInstanceOf(ShardIdentifyRejectedError);
		expect(wsState.connectCalls).toBe(1);
	});

	it('샤드 없음은 재시도 가능한 오류로 남아요', async () => {
		const instance = makeClient();
		const promise = instance.identify();
		await flush();

		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [], shardCount: 0, reason: 'no_shards' });

		await expect(promise).rejects.toBeInstanceOf(NoShardsAvailableError);
	});

	it('IDENTIFY_ACK 전에 소켓이 닫히면 10초 타임아웃을 기다리지 않고 즉시 실패해요', async () => {
		vi.useFakeTimers();
		const instance = makeClient();
		const promise = instance.identify();
		const caught = promise.catch((error: unknown) => error);
		await flush();

		emit(WsOp.HELLO, HELLO);
		wsState.closeCallback?.(1006, 'early close');

		await vi.advanceTimersByTimeAsync(1_000);
		await flush();
		expect(wsState.connectCalls).toBe(2);

		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [0], shardCount: 4 });
		const result = await caught;
		expect(result).toEqual({ shardIds: [0], shardCount: 4 });
	});

	it('ws close 콜백은 지수 백오프 재연결과 재식별로 이어져요', async () => {
		vi.useFakeTimers();
		const instance = makeClient();
		const promise = instance.identify();
		await flush();
		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [0], shardCount: 4 });
		await promise;
		expect(wsState.connectCalls).toBe(1);

		wsState.closeCallback?.(1006, 'gone');
		await vi.advanceTimersByTimeAsync(1_000);
		await flush();
		expect(wsState.connectCalls).toBe(2);

		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [0], shardCount: 4 });
		await flush();
		expect(hasLog('info', 'Successfully re-identified with shard manager')).toBe(true);
	});
});

describe('ShardClient 하트비트 ACK 감시', () => {
	async function identified(): Promise<ShardClient> {
		const instance = makeClient();
		const promise = instance.identify();
		await flush();
		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [0], shardCount: 4 });
		await promise;
		return instance;
	}

	it('ACK가 오면 연결을 유지해요', async () => {
		vi.useFakeTimers();
		await identified();

		for (let i = 0; i < 3; i += 1) {
			await vi.advanceTimersByTimeAsync(10_000);
			emit(WsOp.HEARTBEAT_ACK, { timestamp: 1 });
		}
		expect(wsState.terminated).toBe(0);
		expect(wsState.sent.filter((message) => message.op === WsOp.HEARTBEAT)).toHaveLength(3);
	});

	it('ACK가 한 주기 동안 없으면 소켓을 끊고 재연결해요', async () => {
		vi.useFakeTimers();
		await identified();

		await vi.advanceTimersByTimeAsync(10_000);
		expect(wsState.terminated).toBe(0);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(wsState.terminated).toBe(1);
		expect(hasLog('warn', 'HEARTBEAT_ACK not received')).toBe(true);

		await vi.advanceTimersByTimeAsync(1_000);
		await flush();
		expect(wsState.connectCalls).toBe(2);
	});
});

describe('ShardClient 하트비트 주기', () => {
	it('알려 준 주기가 길면 자가 종료 시간 안에 여러 번 보내도록 줄여요', async () => {
		vi.useFakeTimers();
		const instance = makeClient();
		const promise = instance.identify();
		await flush();
		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [0], shardCount: 4 });
		await promise;

		await vi.advanceTimersByTimeAsync(10_000);
		expect(wsState.sent.filter((message) => message.op === WsOp.HEARTBEAT)).toHaveLength(1);
	});

	it('HELLO가 알려 준 주기로 HEARTBEAT를 보내요', async () => {
		vi.useFakeTimers();
		const instance = makeClient();
		const promise = instance.identify();
		await flush();
		emit(WsOp.HELLO, { ...HELLO, heartbeatInterval: 10_000 });
		emit(WsOp.IDENTIFY_ACK, { shardIds: [0], shardCount: 4 });
		await promise;

		await vi.advanceTimersByTimeAsync(10_000);
		expect(wsState.sent.filter((message) => message.op === WsOp.HEARTBEAT)).toHaveLength(1);
	});
});

describe('ShardClient.destroy', () => {
	it('destroy 후에는 identify 재시도 루프가 끝나요', async () => {
		vi.useFakeTimers();
		// 백오프 지터를 고정해야 destroy 뒤 5초 안에 대기가 끝나요.
		const random = vi.spyOn(Math, 'random').mockReturnValue(0);
		wsState.connectFailures = 100;
		const instance = makeClient();
		const promise = instance.identify();
		const assertion = expect(promise).rejects.toThrow('destroyed');

		await vi.advanceTimersByTimeAsync(5_000);
		instance.destroy();
		await vi.advanceTimersByTimeAsync(5_000);
		await assertion;

		const calls = wsState.connectCalls;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(wsState.connectCalls).toBe(calls);
		random.mockRestore();
	});
});

describe('ShardClient 샤드 상실 (자가 종료)', () => {
	const ACK = { shardIds: [0], shardCount: 4 };

	async function identified(): Promise<{ instance: ShardClient; reasons: string[] }> {
		const instance = makeClient();
		const reasons: string[] = [];
		instance.onFenced((reason) => reasons.push(reason));
		const promise = instance.identify();
		await flush();
		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, ACK);
		await promise;
		return { instance, reasons };
	}

	const identifyMessages = () => wsState.sent.filter((message) => message.op === WsOp.IDENTIFY);

	it('매니저에 다시 붙지 못하면 정해진 시간 뒤에 한 번만 알리고 재연결을 그만둬요', async () => {
		vi.useFakeTimers();
		const { instance, reasons } = await identified();

		wsState.connectFailures = Number.POSITIVE_INFINITY;
		wsState.closeCallback?.(1006, 'gone');
		await vi.advanceTimersByTimeAsync(DEFAULT_SHARD_SELF_STOP_MS - 1);
		expect(reasons).toEqual([]);
		expect(instance.isFenced()).toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		expect(reasons).toHaveLength(1);
		expect(instance.isFenced()).toBe(true);
		expect(wsState.aborted).toBe(1);

		const calls = wsState.connectCalls;
		await vi.advanceTimersByTimeAsync(120_000);
		expect(wsState.connectCalls).toBe(calls);
		expect(reasons).toHaveLength(1);
	});

	it('HEARTBEAT_ACK를 받는 동안에는 알리지 않고, 확인된 하트비트를 보낸 시각부터 재요', async () => {
		vi.useFakeTimers();
		const { reasons } = await identified();

		for (let i = 0; i < 12; i += 1) {
			await vi.advanceTimersByTimeAsync(10_000);
			emit(WsOp.HEARTBEAT_ACK, { timestamp: 1 });
		}
		expect(reasons).toEqual([]);

		await vi.advanceTimersByTimeAsync(10_000 + 5_000);
		emit(WsOp.HEARTBEAT_ACK, { timestamp: 1 });
		wsState.connectFailures = Number.POSITIVE_INFINITY;
		wsState.closeCallback?.(1006, 'gone');
		await vi.advanceTimersByTimeAsync(DEFAULT_SHARD_SELF_STOP_MS - 5_000);
		expect(reasons).toHaveLength(1);
	});

	it('잠깐 끊겼다가 다시 식별되면 계속 돌아요', async () => {
		vi.useFakeTimers();
		const { reasons } = await identified();

		wsState.connectFailures = 3;
		wsState.closeCallback?.(1006, 'manager restart');
		await vi.advanceTimersByTimeAsync(15_000);
		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, ACK);
		await flush();
		for (let i = 0; i < 12; i += 1) {
			await vi.advanceTimersByTimeAsync(10_000);
			emit(WsOp.HEARTBEAT_ACK, { timestamp: 1 });
		}
		expect(reasons).toEqual([]);
	});

	it('매니저가 40초 만에 돌아오면 자가 종료 전에 다시 붙어요', async () => {
		vi.useFakeTimers();
		vi.spyOn(Math, 'random').mockReturnValue(0.999);
		const { reasons } = await identified();

		wsState.connectFailures = Number.POSITIVE_INFINITY;
		wsState.closeCallback?.(1006, 'manager restart');
		await vi.advanceTimersByTimeAsync(40_000);
		wsState.connectFailures = 0;
		await vi.advanceTimersByTimeAsync(10_000);
		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, ACK);
		await flush();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(reasons).toEqual([]);
		vi.mocked(Math.random).mockRestore();
	});

	it('재식별이 invalid_shards로 거절되면 다시 시도하다가, 계속 거절되면 알려요', async () => {
		vi.useFakeTimers();
		const { reasons } = await identified();

		wsState.closeCallback?.(1006, 'half-open');
		for (let elapsed = 0; elapsed < DEFAULT_SHARD_SELF_STOP_MS; elapsed += 1_000) {
			await vi.advanceTimersByTimeAsync(1_000);
			const before = identifyMessages().length;
			emit(WsOp.HELLO, HELLO);
			if (identifyMessages().length > before) emit(WsOp.IDENTIFY_ACK, { shardIds: [], shardCount: 0, reason: 'invalid_shards' });
			await flush();
		}
		expect(identifyMessages().length).toBeGreaterThan(2);
		expect(reasons).toHaveLength(1);
	});

	it('재식별이 invalid_token으로 거절되면 바로 알려요', async () => {
		vi.useFakeTimers();
		const { reasons } = await identified();

		wsState.closeCallback?.(1006, 'gone');
		await vi.advanceTimersByTimeAsync(1_000);
		emit(WsOp.HELLO, HELLO);
		emit(WsOp.IDENTIFY_ACK, { shardIds: [], shardCount: 0, reason: 'invalid_token' });
		await flush();
		expect(reasons).toHaveLength(1);
		expect(wsState.aborted).toBe(1);
	});

	it('늦게 등록한 콜백도 호출해요', async () => {
		vi.useFakeTimers();
		const { instance } = await identified();
		await vi.advanceTimersByTimeAsync(DEFAULT_SHARD_SELF_STOP_MS);

		const late = vi.fn();
		instance.onFenced(late);
		expect(late).toHaveBeenCalledTimes(1);
	});

	it('정상 종료는 샤드를 바로 넘겨도 된다는 코드로 닫고, 이후에는 알리지 않아요', async () => {
		vi.useFakeTimers();
		const { instance, reasons } = await identified();

		instance.destroy();
		expect(wsState.destroyCodes).toEqual([SHARDS_RELEASED_CLOSE_CODE]);
		await vi.advanceTimersByTimeAsync(DEFAULT_SHARD_SELF_STOP_MS * 2);
		expect(reasons).toEqual([]);
	});

	it('IDENTIFY에 프로세스 ID와 자가 종료 시간을 실어요', async () => {
		await identified();
		expect(identifyMessages()[0]!.payload).toMatchObject({
			instanceId: expect.any(String),
			selfStopMs: DEFAULT_SHARD_SELF_STOP_MS
		});
	});
});
