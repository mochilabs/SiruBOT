import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ManagedRedisSubscriber } from './redisSubscriber.ts';

const bulk = (value: string) => `$${Buffer.byteLength(value)}\r\n${value}\r\n`;

// SUBSCRIBE에는 구독 확인을, 나머지 명령에는 OK를 돌려주는 최소 RESP 서버예요.
function fakeRedis(sockets: Set<Socket>): Server {
	return createServer((socket) => {
		sockets.add(socket);
		socket.on('close', () => sockets.delete(socket));
		socket.on('data', (data) => {
			for (const command of data.toString().split(/(?=\*\d+\r\n)/)) {
				const parts = command.split('\r\n').filter((_, index) => index > 0 && index % 2 === 0);
				const name = parts[0]?.toUpperCase();
				if (name === 'SUBSCRIBE' || name === 'UNSUBSCRIBE') {
					const count = name === 'SUBSCRIBE' ? 1 : 0;
					socket.write(`*3\r\n${bulk(name.toLowerCase())}${bulk(parts[1]!)}:${count}\r\n`);
				} else {
					socket.write('+OK\r\n');
				}
			}
		});
	});
}

const listen = (server: Server, port: number) =>
	new Promise<number>((resolve) => server.listen(port, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

async function freePort(): Promise<number> {
	const server = createServer();
	const port = await listen(server, 0);
	await new Promise((resolve) => server.close(resolve));
	return port;
}

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

describe('ManagedRedisSubscriber (실제 node-redis)', () => {
	const sockets = new Set<Socket>();
	let server: Server | null = null;
	let subscriber: ManagedRedisSubscriber | null = null;

	const make = (port: number) =>
		(subscriber = new ManagedRedisSubscriber({
			name: '테스트',
			url: `redis://127.0.0.1:${port}`,
			logger,
			bindings: [{ channel: 'ch1', onMessage: vi.fn() }],
			reconnectDelayMs: 50,
			reconnectMaxDelayMs: 100
		}));

	afterEach(async () => {
		await subscriber?.stop();
		for (const socket of sockets) socket.destroy();
		if (server) await new Promise((resolve) => server!.close(resolve));
		server = null;
	});

	it('Redis가 꺼져 있어도 start()가 곧 끝나고, 켜지면 구독해요', async () => {
		const port = await freePort();
		const target = make(port);

		await target.start();
		expect(target.isSubscribed).toBe(false);

		server = fakeRedis(sockets);
		await listen(server, port);
		await vi.waitFor(() => expect(target.isSubscribed).toBe(true), { timeout: 2000 });
	});

	it('첫 연결을 기다리는 중 stop()하면 그 뒤에 Redis가 켜져도 연결하지 않아요', async () => {
		const port = await freePort();
		const target = make(port);

		const starting = target.start();
		await target.stop();
		await starting;

		let connections = 0;
		server = fakeRedis(sockets);
		server.on('connection', () => connections++);
		await listen(server, port);
		await new Promise((resolve) => setTimeout(resolve, 2500));
		expect(connections).toBe(0);
		expect(target.isSubscribed).toBe(false);
	}, 10_000);
});
