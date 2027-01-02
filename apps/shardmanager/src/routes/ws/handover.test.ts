import { connect, createServer, type Server, type Socket } from 'node:net';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyWebsocket from '@fastify/websocket';
import { ShardClient } from '@sirubot/shardclient';
import { SHARD_SHUTDOWN_CAP_MS } from '@sirubot/shardclient/ws-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import wsRoutes from './index.ts';
import { ShardRegistry } from '../../core/shardRegistry.ts';
import type { DiscordNotifier } from '../../utils/discordNotifier.ts';

const AUTH_KEY = 'ws-test-key';
const logger = { info: () => {}, warn: () => {}, error: () => {} };
const silentNotifier = new Proxy({}, { get: () => async () => {} }) as DiscordNotifier;

/** A link that can go silent: nothing is forwarded and neither side learns that the other is gone. */
async function startLink(targetPort: number) {
	const sockets: Socket[] = [];
	let cut = false;
	const server: Server = createServer((inbound) => {
		inbound.on('error', () => {});
		sockets.push(inbound);
		if (cut) return void inbound.destroy();
		const outbound = connect(targetPort, '127.0.0.1');
		outbound.on('error', () => {});
		sockets.push(outbound);
		inbound.on('data', (chunk) => !cut && outbound.write(chunk));
		outbound.on('data', (chunk) => !cut && inbound.write(chunk));
		inbound.on('close', () => !cut && outbound.destroy());
		outbound.on('close', () => !cut && inbound.destroy());
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	return {
		port: typeof address === 'object' && address !== null ? address.port : 0,
		cut: () => void (cut = true),
		close: () => {
			for (const socket of sockets) socket.destroy();
			server.close();
		}
	};
}

async function advance(ms: number) {
	for (let elapsed = 0; elapsed < ms; elapsed += 1_000) {
		await vi.advanceTimersByTimeAsync(1_000);
		for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
	}
}

describe('shard handover between two processes', () => {
	const cleanups: Array<() => unknown> = [];

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
	});

	afterEach(async () => {
		vi.useRealTimers();
		for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
	});

	async function startManager() {
		const registry = new ShardRegistry(2, 2, silentNotifier);
		const app: FastifyInstance = Fastify({ forceCloseConnections: true });
		app.decorate('manager', {
			getRegistry: () => registry,
			getNotifier: () => silentNotifier,
			getLedger: () => null,
			getAuthKey: () => AUTH_KEY
		} as never);
		await app.register(fastifyWebsocket);
		await app.register(wsRoutes);
		await app.listen({ port: 0, host: '127.0.0.1' });
		cleanups.push(
			() => app.close(),
			() => registry.destroy()
		);
		const address = app.server.address();
		return typeof address === 'object' && address !== null ? address.port : 0;
	}

	function makeClient(port: number) {
		const client = new ShardClient({ logger, serverURL: `ws://127.0.0.1:${port}/`, authKey: AUTH_KEY });
		cleanups.push(() => client.destroy());
		return client;
	}

	async function identify(client: ShardClient) {
		let result: number[] | 'none' | undefined;
		client.identify().then(
			(identity) => (result = identity.shardIds),
			() => (result = 'none')
		);
		while (result === undefined) await advance(1_000);
		return result;
	}

	it('fences the cut-off process well before the waiting one gets its shards', async () => {
		const port = await startManager();
		const link = await startLink(port);
		cleanups.push(() => link.close());

		const running = makeClient(link.port);
		let fencedAt: number | null = null;
		running.onFenced(() => (fencedAt = Date.now()));
		expect(await identify(running)).toEqual([0, 1]);
		await advance(25_000);

		link.cut();
		const cutAt = Date.now();
		const waiting = makeClient(port);
		let takenAt: number | null = null;
		while (takenAt === null && Date.now() - cutAt < 200_000) {
			if ((await identify(waiting)) !== 'none') takenAt = Date.now();
			else await advance(5_000);
		}

		expect(fencedAt).not.toBeNull();
		expect(takenAt).not.toBeNull();
		expect(takenAt!).toBeGreaterThan(fencedAt! + SHARD_SHUTDOWN_CAP_MS);
		expect(takenAt! - cutAt).toBeLessThanOrEqual(100_000);
	});

	it('hands shards over at once after a clean shutdown', async () => {
		const port = await startManager();
		const running = makeClient(port);
		await identify(running);

		running.destroy();
		await advance(1_000);
		const releasedAt = Date.now();
		expect(await identify(makeClient(port))).toEqual([0, 1]);
		expect(Date.now() - releasedAt).toBeLessThanOrEqual(2_000);
	});
});
