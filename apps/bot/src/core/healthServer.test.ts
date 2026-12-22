import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Collection, Status, type Client } from 'discord.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTesting } from '../lib/config.ts';
import { makeTestConfig } from '../lib/config.testing.ts';
import { startHealthServer } from './healthServer.ts';

const GRACE_MS = 120_000;

function fakeClient(shardCount = 2) {
	const shards = new Collection<number, { id: number; status: Status }>();
	for (let id = 0; id < shardCount; id++) shards.set(id, { id, status: Status.Ready });
	const state = { ready: true };
	const client = {
		isReady: () => state.ready,
		once: vi.fn(),
		logger: { info: vi.fn() },
		ws: { status: Status.Ready, shards }
	};
	return { client: client as unknown as Client, shards, state };
}

describe('health server', () => {
	let server: Server | undefined;

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
		setConfigForTesting(makeTestConfig({ HEALTH_PORT: '0' }));
	});

	afterEach(() => {
		server?.closeAllConnections();
		server?.close();
		server = undefined;
		setConfigForTesting(null);
		vi.useRealTimers();
	});

	async function start(client: Client) {
		const started = await startHealthServer(client);
		server = started;
		if (!started.listening) await new Promise<void>((resolve) => void started.once('listening', resolve));
		const { port } = started.address() as AddressInfo;
		return async () => (await fetch(`http://127.0.0.1:${port}/`)).status;
	}

	it('answers 503 until the client is first ready, however long boot takes', async () => {
		const { client, shards, state } = fakeClient();
		state.ready = false;
		shards.get(0)!.status = Status.Connecting;
		const probe = await start(client);

		expect(await probe()).toBe(503);
		await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
		expect(await probe()).toBe(503);
	});

	it('fails once a shard stays unready past the grace, although isReady() stays true', async () => {
		const { client, shards } = fakeClient();
		const probe = await start(client);
		expect(await probe()).toBe(200);

		shards.get(1)!.status = Status.Connecting;
		await vi.advanceTimersByTimeAsync(GRACE_MS - 10_000);
		expect(await probe()).toBe(200);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(await probe()).toBe(503);

		shards.get(1)!.status = Status.Ready;
		expect(await probe()).toBe(200);
	});

	it('counts the grace from when the shard became unhealthy, not from the first probe', async () => {
		const { client, shards } = fakeClient();
		const probe = await start(client);
		expect(await probe()).toBe(200);

		shards.get(0)!.status = Status.Disconnected;
		await vi.advanceTimersByTimeAsync(GRACE_MS + 10_000);
		expect(await probe()).toBe(503);
	});

	it('restarts the grace after a resume', async () => {
		const { client, shards } = fakeClient();
		const probe = await start(client);
		expect(await probe()).toBe(200);

		for (let i = 0; i < 3; i++) {
			shards.get(0)!.status = Status.Resuming;
			await vi.advanceTimersByTimeAsync(GRACE_MS - 10_000);
			expect(await probe()).toBe(200);
			shards.get(0)!.status = Status.Ready;
			await vi.advanceTimersByTimeAsync(10_000);
			expect(await probe()).toBe(200);
		}
	});
});
