import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LavalinkLogger } from './deps.ts';
import { RedisStore } from './redisStore.ts';

const makeLogger = () => {
	const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), trace: vi.fn(), getSubLogger: () => logger };
	return logger as unknown as LavalinkLogger;
};

const listen = (server: Server, port: number) =>
	new Promise<number>((resolve) => server.listen(port, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

describe('RedisStore 첫 연결', () => {
	const sockets = new Set<Socket>();
	let server: Server | null = null;
	let store: RedisStore | null = null;

	afterEach(async () => {
		await store?.disconnect();
		for (const socket of sockets) socket.destroy();
		if (server) await new Promise((resolve) => server!.close(resolve));
		server = null;
	});

	it('Redis가 꺼져 있으면 잠시만 기다리고, 켜지면 백그라운드에서 연결해요', async () => {
		const probe = createServer();
		const port = await listen(probe, 0);
		await new Promise((resolve) => probe.close(resolve));
		store = new RedisStore({ url: `redis://127.0.0.1:${port}` }, { logger: makeLogger(), getAudio: () => undefined });

		await expect(store.connect(100)).resolves.toBe(false);
		expect(store.ready).toBe(false);

		server = createServer((socket) => {
			sockets.add(socket);
			socket.on('data', () => socket.write('+OK\r\n+OK\r\n'));
		});
		await listen(server, port);
		await vi.waitFor(() => expect(store!.ready).toBe(true), { timeout: 4_000 });
	}, 8_000);
});
