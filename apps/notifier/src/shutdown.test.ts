import { describe, expect, it, vi } from 'vitest';
import { createShutdown } from './shutdown.ts';

function makeTargets(order: string[], sending: Promise<void>) {
	const step = (name: string) => async () => {
		order.push(name);
	};
	return {
		server: { close: step('server.close') },
		pollers: [
			{
				stop: () => void order.push('poller.stop'),
				settled: step('poller.settled')
			}
		],
		dispatcher: { drain: () => sending.then(() => void order.push('sent')) },
		hub: { stop: step('hub.stop') },
		redis: { disconnect: step('redis') },
		disconnectDb: step('db')
	};
}

describe('createShutdown', () => {
	it('새 요청을 막고 폴러를 멈춘 뒤, 보내는 알림을 기다렸다가 허브, Redis, DB 순으로 닫아요', async () => {
		const order: string[] = [];
		let finishSending!: () => void;
		const sending = new Promise<void>((resolve) => (finishSending = resolve));
		const done = createShutdown(makeTargets(order, sending), 9_000)();
		await vi.waitFor(() => expect(order).toContain('poller.settled'));
		expect(order).toEqual(['poller.stop', 'server.close', 'poller.settled']);
		finishSending();
		await done;
		expect(order.slice(3)).toEqual(['sent', 'hub.stop', 'redis', 'db']);
	});

	it('전송이 제한 시간을 넘기면 기다리지 않고 연결을 닫아요', async () => {
		const order: string[] = [];
		await createShutdown(makeTargets(order, new Promise(() => {})), 40)();
		expect(order.slice(-3)).toEqual(['hub.stop', 'redis', 'db']);
	});

	it('한 단계가 실패해도 다음 단계를 닫아요', async () => {
		const order: string[] = [];
		const targets = makeTargets(order, Promise.resolve());
		targets.hub.stop = () => Promise.reject(new Error('boom'));
		await createShutdown(targets, 9_000)();
		expect(order.slice(-2)).toEqual(['redis', 'db']);
	});

	it('닫기가 멈춰도 전체 제한 시간이 지나면 끝나고, 두 번 불러도 한 번만 닫아요', async () => {
		const order: string[] = [];
		const targets = makeTargets(order, Promise.resolve());
		targets.hub.stop = () => new Promise<void>(() => {});
		const close = createShutdown(targets, 30);
		await Promise.all([close(), close()]);
		expect(order.filter((name) => name === 'server.close')).toHaveLength(1);
	});
});
