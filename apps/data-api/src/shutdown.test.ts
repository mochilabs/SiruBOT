import { get, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerPlayerRoutes } from './routes/player.ts';
import { createClose, type CloseSteps } from './shutdown.ts';

const open = (port: number, path: string) => new Promise<IncomingMessage>((resolve, reject) => get({ port, path }, resolve).on('error', reject));
const ended = (response: IncomingMessage) => new Promise<void>((resolve) => response.on('data', () => {}).on('close', () => resolve()));
const never = () => new Promise<void>(() => {});

const makeSteps = (calls: string[], overrides: Partial<CloseSteps> = {}): CloseSteps => ({
	fastify: {
		close: async () => void calls.push('http.close'),
		server: { closeAllConnections: () => void calls.push('http.closeAllConnections'), closeIdleConnections: () => {} }
	},
	schedulers: [() => void calls.push('scheduler.stop')],
	hubs: [{ stop: async () => void calls.push('hub.stop') }],
	disconnectCache: async () => void calls.push('cache.disconnect'),
	disconnectDb: async () => void calls.push('db.disconnect'),
	...overrides
});

describe('data-api 종료', () => {
	afterEach(() => void vi.useRealTimers());

	it('HTTP → 스케줄러 → 허브 → Redis → DB 순서로 한 번만 닫아요', async () => {
		const calls: string[] = [];
		const close = createClose(makeSteps(calls), 9_000);
		await Promise.all([close(), close()]);
		expect(calls).toEqual(['http.close', 'scheduler.stop', 'hub.stop', 'cache.disconnect', 'db.disconnect']);
	});

	it('모든 단계가 멈춰도 전체 상한 안에 끝나요', async () => {
		vi.useFakeTimers();
		const calls: string[] = [];
		const done = vi.fn();
		const steps = makeSteps(calls, {
			fastify: {
				close: never,
				server: { closeAllConnections: () => void calls.push('http.closeAllConnections'), closeIdleConnections: () => {} }
			},
			hubs: [{ stop: never }],
			disconnectCache: never,
			disconnectDb: never
		});
		void createClose(steps, 9_000)().then(done);
		await vi.advanceTimersByTimeAsync(8_500);
		expect(done).toHaveBeenCalled();
		expect(calls).toEqual(['http.closeAllConnections', 'scheduler.stop']);
	});

	it('SSE가 열려 있어도 먼저 끝내고, 진행 중 요청은 마저 응답해요', async () => {
		const fastify = Fastify({ logger: false });
		registerPlayerRoutes(fastify, {});
		let release: () => void = () => {};
		fastify.get('/slow', () => new Promise((resolve) => (release = () => resolve({ ok: true }))));
		await fastify.listen({ port: 0, host: '127.0.0.1' });
		const { port } = fastify.server.address() as AddressInfo;

		const stream = await open(port, '/v1/player/123456789012345678/stream');
		const streamEnded = ended(stream);
		const slow = open(port, '/slow');
		await new Promise((resolve) => setTimeout(resolve, 50));

		const closing = createClose(makeSteps([], { fastify }), 9_000)();
		await streamEnded;
		release();
		const response = await slow;
		expect(response.statusCode).toBe(200);
		response.resume();
		await closing;
	}, 4_000);
});
