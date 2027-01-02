import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { notifySseSubscribers } from '../services/playerHub.ts';
import { registerPlayerRoutes } from './player.ts';

function createFakeRawResponse() {
	const emitter = new EventEmitter();
	const raw = Object.assign(emitter, {
		writableEnded: false,
		destroyed: false,
		writeHead: vi.fn(),
		write: vi.fn((_chunk: string) => true),
		end: vi.fn(() => {
			raw.writableEnded = true;
			raw.emit('close');
		}),
		destroy: vi.fn(() => {
			raw.destroyed = true;
			raw.emit('close');
		})
	});
	return raw;
}

type FakeRaw = ReturnType<typeof createFakeRawResponse>;
type StreamHandler = (request: { params: { guildId: string } }, reply: { hijack: () => void; raw: FakeRaw }) => Promise<void>;

function registerAndGetStreamHandler(): { handler: StreamHandler; preClose: () => Promise<void> } {
	let handler!: StreamHandler;
	let preClose!: () => Promise<void>;
	const fakeFastify = {
		addHook: vi.fn((name: string, fn: () => Promise<void>) => {
			if (name === 'preClose') preClose = fn;
		}),
		get: vi.fn((path: string, fn: StreamHandler) => {
			if (path === '/v1/player/:guildId/stream') handler = fn;
		}),
		post: vi.fn(),
		delete: vi.fn()
	};
	registerPlayerRoutes(fakeFastify as never, {});
	return { handler, preClose };
}

describe('player SSE stream lifecycle', () => {
	it('error 이벤트가 오면 멱등하게 정리하고 이후 브로드캐스트에서 제거해요', async () => {
		const raw = createFakeRawResponse();
		const { handler } = registerAndGetStreamHandler();
		const guildId = '123456789012345678';

		await handler({ params: { guildId } }, { hijack: vi.fn(), raw });
		notifySseSubscribers(guildId, '{"ok":1}');
		expect(raw.write).toHaveBeenCalledWith('event: state\ndata: {"ok":1}\n\n');

		raw.emit('error', new Error('ECONNRESET'));
		raw.emit('close');

		const callsAfterError = raw.write.mock.calls.length;
		notifySseSubscribers(guildId, '{"ok":2}');
		expect(raw.write.mock.calls.length).toBe(callsAfterError);
	});

	it('writableEnded 상태에서는 쓰지 않고 구독을 정리해요', async () => {
		const raw = createFakeRawResponse();
		const { handler } = registerAndGetStreamHandler();
		const guildId = '123456789012345679';

		await handler({ params: { guildId } }, { hijack: vi.fn(), raw });
		const before = raw.write.mock.calls.length;
		raw.writableEnded = true;

		notifySseSubscribers(guildId, '{"ok":1}');
		notifySseSubscribers(guildId, '{"ok":2}');
		expect(raw.write.mock.calls.length).toBe(before);
	});

	it('write()가 false를 반환하는 백프레셔가 계속되면 스트림을 끊어요', async () => {
		const raw = createFakeRawResponse();
		raw.write.mockImplementation(() => false);
		const { handler } = registerAndGetStreamHandler();
		const guildId = '123456789012345680';

		await handler({ params: { guildId } }, { hijack: vi.fn(), raw });
		notifySseSubscribers(guildId, '{"n":1}');
		notifySseSubscribers(guildId, '{"n":2}');
		notifySseSubscribers(guildId, '{"n":3}');

		expect(raw.destroy).toHaveBeenCalledTimes(1);
		const callsAfterDestroy = raw.write.mock.calls.length;
		notifySseSubscribers(guildId, '{"n":4}');
		expect(raw.write.mock.calls.length).toBe(callsAfterDestroy);
	});

	it('drain 이벤트가 오면 다시 쓰기 시작해요', async () => {
		const raw = createFakeRawResponse();
		raw.write.mockImplementationOnce(() => true).mockImplementationOnce(() => false);
		const { handler } = registerAndGetStreamHandler();
		const guildId = '123456789012345681';

		await handler({ params: { guildId } }, { hijack: vi.fn(), raw });
		notifySseSubscribers(guildId, '{"n":1}');
		const blocked = raw.write.mock.calls.length;
		notifySseSubscribers(guildId, '{"n":2}');
		expect(raw.write.mock.calls.length).toBe(blocked);

		raw.write.mockImplementation(() => true);
		raw.emit('drain');
		// 흘린 상태들 중 마지막 상태만 한 번 보내요.
		expect(raw.write.mock.calls.length).toBe(blocked + 1);
		expect(raw.write.mock.lastCall?.[0]).toBe('event: state\ndata: {"n":2}\n\n');
		notifySseSubscribers(guildId, '{"n":3}');
		expect(raw.write.mock.calls.length).toBe(blocked + 2);
		expect(raw.destroy).not.toHaveBeenCalled();
	});

	it('preClose 훅이 열린 스트림을 모두 종료해요', async () => {
		const raw = createFakeRawResponse();
		const { handler, preClose } = registerAndGetStreamHandler();

		await handler({ params: { guildId: '123456789012345682' } }, { hijack: vi.fn(), raw });
		await preClose();
		expect(raw.end).toHaveBeenCalledTimes(1);
	});
});

describe('GET /v1/charts/:id', () => {
	it('crawler의 차트를 그대로 주고, 못 받으면 502로 이유를 알려요', async () => {
		type Handler = (
			request: { params: unknown },
			reply: { code: (status: number) => unknown; send: (body: unknown) => unknown }
		) => Promise<unknown>;
		const handlers = new Map<string, Handler>();
		const ignore = vi.fn();
		registerPlayerRoutes(
			{ addHook: ignore, post: ignore, delete: ignore, get: (path: string, fn: Handler) => handlers.set(path, fn) } as never,
			{}
		);
		const call = async (id: string) => {
			const reply = {
				status: 200,
				body: undefined as unknown,
				code: (status: number) => ((reply.status = status), reply),
				send: (body: unknown) => ((reply.body = body), reply)
			};
			await handlers.get('/v1/charts/:id')!({ params: { id } }, reply);
			return reply;
		};
		const chart = { id: 'melon', fetchedAt: 1, entries: [{ rank: 1, title: '노래', artist: '가수' }] };
		const fetchMock = vi.fn(async () => Response.json(chart));
		vi.stubGlobal('fetch', fetchMock);
		try {
			expect(await call('melon')).toMatchObject({ status: 200, body: chart });
			expect((await call('nope')).status).toBe(400);
			fetchMock.mockRejectedValueOnce(new Error('down'));
			expect(await call('melon')).toMatchObject({ status: 502, body: { error: 'chart_unavailable' } });
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
