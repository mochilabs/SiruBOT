import { getLogger } from './utils/logger.ts';
import { withDeadline } from './utils/withDeadline.ts';

const logger = getLogger('shutdown');

const CLOSE_RESERVE_MS = 3_000;

export interface ShutdownTargets {
	server: { close(): PromiseLike<unknown> };
	pollers: { stop(): void; settled(): Promise<void> }[];
	dispatcher: { drain(): Promise<void> };
	hub: { stop(): Promise<void> };
	redis: { disconnect(): Promise<void> };
	disconnectDb: () => Promise<void>;
}

export function createShutdown(targets: ShutdownTargets, totalMs: number): () => Promise<void> {
	const drainMs = totalMs - Math.min(CLOSE_RESERVE_MS, totalMs / 2);
	let closing: Promise<void> | null = null;

	const step = async (name: string, run: () => PromiseLike<unknown>) => {
		try {
			await run();
		} catch (error) {
			logger.warn(`${name} 종료 실패:`, String(error));
		}
	};

	const finishWork = async () => {
		for (const poller of targets.pollers) poller.stop();
		// 진행 중인 요청과 틱이 알림을 더 만들 수 있어서, 둘이 끝난 뒤에 전송을 기다려요.
		await Promise.all([step('server', () => targets.server.close()), ...targets.pollers.map((poller) => poller.settled())]);
		await targets.dispatcher.drain();
	};

	const run = async () => {
		await step('alerts', () => withDeadline(finishWork(), drainMs));
		await step('hub', () => targets.hub.stop());
		await step('redis', () => targets.redis.disconnect());
		await step('db', () => targets.disconnectDb());
	};

	return () => (closing ??= step('shutdown', () => withDeadline(run(), totalMs)));
}
