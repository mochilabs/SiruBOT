import { describe, expect, it, vi } from 'vitest';
import { STOPPABLES_TIMEOUT_MS } from '../lib/lifecycle.ts';
import { createShutdownHandler, runShutdown, type ShutdownDeps } from './shutdown.ts';

const makeDeps = (calls: string[]) => {
	const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
	const deps = {
		logger,
		container: {
			audio: {
				nodeManager: { nodes: new Map([['n1', { id: 'n1', sessionId: 'sess1' }]]) },
				removeAllListeners: () => void calls.push('audio.removeAllListeners')
			},
			redisStore: {
				getNodeSessionStore: () => ({
					save: async (id: string) => {
						calls.push(`session.save:${id}`);
						return true;
					}
				}),
				flushPendingWrites: async () => void calls.push('redis.flushPendingWrites'),
				releaseShards: async (id: string, shardIds: number[]) => void calls.push(`redis.releaseShards:${id}:${shardIds}`),
				disconnect: async () => void calls.push('redis.disconnect')
			},
			lavalinkHandler: { cleanup: () => void calls.push('lavalinkHandler.cleanup') },
			redisSubscribers: ['s1', 's2'].map((name) => ({
				name,
				start: async () => {},
				stop: async () => void calls.push(`subscriber.stop:${name}`)
			})),
			stoppables: ['o1', 'o2'].map((name) => ({
				name,
				stop: async () => void calls.push(`stoppable.stop:${name}`)
			})),
			db: { $disconnect: async () => void calls.push('db.$disconnect') },
			shardClient: {
				getReleasableShards: () => ({ instanceId: 'me', shardIds: [0] }),
				destroy: () => void calls.push('shardClient.destroy')
			}
		},
		client: { destroy: async () => void calls.push('client.destroy') },
		refuseInteractions: () => void calls.push('interactions.refuse'),
		timeoutMs: 9_000,
		getHealthServer: () => ({ close: () => void calls.push('health.close') }),
		shardIds: [0],
		closeSentry: async () => void calls.push('sentry.close'),
		exit: (code: number) => void calls.push(`exit:${code}`)
	};
	return { deps: deps as unknown as ShutdownDeps, logger };
};

const EXPECTED_ORDER = [
	'interactions.refuse',
	'health.close',
	'session.save:n1',
	'lavalinkHandler.cleanup',
	'audio.removeAllListeners',
	'subscriber.stop:s1',
	'subscriber.stop:s2',
	'stoppable.stop:o1',
	'stoppable.stop:o2',
	'redis.flushPendingWrites',
	'db.$disconnect',
	'client.destroy',
	'shardClient.destroy',
	'redis.releaseShards:me:0',
	'redis.disconnect',
	'sentry.close',
	'exit:0'
];

describe('shutdown 시퀀스', () => {
	it('종료 순서가 세션 저장 → 정리 → 구독 stop → 소유자 stop → DB → 게이트웨이 → 샤드 → Redis → Sentry → exit 예요', async () => {
		const calls: string[] = [];
		const { deps } = makeDeps(calls);
		await runShutdown(deps, 'SIGTERM');
		expect(calls).toEqual(EXPECTED_ORDER);
	});

	it('중간 단계가 실패해도 이후 단계를 계속 진행해요', async () => {
		const calls: string[] = [];
		const { deps, logger } = makeDeps(calls);
		deps.container.redisStore!.getNodeSessionStore = () => {
			throw new Error('redis down');
		};
		deps.container.redisSubscribers![0].stop = async () => {
			throw new Error('stop failed');
		};
		deps.container.redisStore!.flushPendingWrites = async () => {
			throw new Error('flush failed');
		};
		await runShutdown(deps, 'SIGINT');
		expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Failed to save node sessions during shutdown'));
		expect(calls).toEqual(
			EXPECTED_ORDER.filter((c) => c !== 'session.save:n1' && c !== 'subscriber.stop:s1' && c !== 'redis.flushPendingWrites')
		);
	});

	it('소유자 stop이 던져도 나머지 stop과 이후 단계를 계속 진행해요', async () => {
		const calls: string[] = [];
		const { deps, logger } = makeDeps(calls);
		deps.container.stoppables![0].stop = async () => {
			throw new Error('flush failed');
		};
		await runShutdown(deps, 'SIGTERM');
		expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Failed to stop o1 during shutdown'));
		expect(calls).toEqual(EXPECTED_ORDER.filter((c) => c !== 'stoppable.stop:o1'));
	});

	it('소유자 stop이 멈춰도 상한 시간 뒤에 다음 단계로 넘어가요', async () => {
		vi.useFakeTimers();
		try {
			const calls: string[] = [];
			const { deps, logger } = makeDeps(calls);
			deps.container.stoppables![0].stop = () => new Promise<void>(() => {});
			const done = runShutdown(deps, 'SIGTERM');
			await vi.advanceTimersByTimeAsync(STOPPABLES_TIMEOUT_MS);
			await done;
			expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(`${STOPPABLES_TIMEOUT_MS}ms`));
			expect(calls).toEqual(EXPECTED_ORDER.filter((c) => c !== 'stoppable.stop:o1'));
		} finally {
			vi.useRealTimers();
		}
	});

	it('모든 단계가 멈춰도 각자 제한 시간 뒤에 넘어가 상한 안에 종료해요', async () => {
		vi.useFakeTimers();
		try {
			const calls: string[] = [];
			const { deps } = makeDeps(calls);
			const never = () => new Promise<never>(() => {});
			deps.container.redisStore!.getNodeSessionStore = () => ({ save: never }) as never;
			deps.container.redisSubscribers![0].stop = never;
			deps.container.stoppables![0].stop = never;
			deps.container.redisStore!.flushPendingWrites = never;
			deps.container.redisStore!.releaseShards = never;
			deps.container.redisStore!.disconnect = never;
			deps.container.db!.$disconnect = never;
			deps.client.destroy = never;
			deps.closeSentry = never;
			void runShutdown(deps, 'SIGTERM');
			await vi.advanceTimersByTimeAsync(8_999);
			expect(calls).toContain('shardClient.destroy');
			expect(calls.at(-1)).toBe('exit:0');
		} finally {
			vi.useRealTimers();
		}
	});

	it('전체 상한이 지나면 남은 단계를 버리고 종료해요. 세션 저장은 그 전에 끝나요', async () => {
		vi.useFakeTimers();
		try {
			const calls: string[] = [];
			const { deps } = makeDeps(calls);
			deps.timeoutMs = 1_000;
			deps.container.stoppables![0].stop = () => new Promise<void>(() => {});
			void runShutdown(deps, 'SIGTERM');
			await vi.advanceTimersByTimeAsync(1_000);
			expect(calls).toContain('session.save:n1');
			expect(calls.slice(-2)).toEqual(['shardClient.destroy', 'exit:1']);
			await vi.advanceTimersByTimeAsync(20_000);
			expect(calls.filter((call) => call.startsWith('exit:'))).toEqual(['exit:1']);
		} finally {
			vi.useRealTimers();
		}
	});

	it('소유권을 잃었으면 Redis에서 샤드를 내놓지 않아요', async () => {
		const calls: string[] = [];
		const { deps } = makeDeps(calls);
		deps.container.shardClient!.getReleasableShards = () => null;
		await runShutdown(deps, 'SIGTERM');
		expect(calls).toEqual(EXPECTED_ORDER.filter((c) => !c.startsWith('redis.releaseShards')));
	});

	it('재진입 가드: 시그널이 중복 도착해도 한 번만 실행해요', async () => {
		const calls: string[] = [];
		const { deps } = makeDeps(calls);
		const handler = createShutdownHandler(deps);
		await Promise.all([handler('SIGINT'), handler('SIGTERM')]);
		await handler('SIGTERM');
		expect(calls).toEqual(EXPECTED_ORDER);
	});
});
