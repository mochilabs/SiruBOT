import type { Server } from 'node:http';
import type { Container } from '@sapphire/pieces';
import { NodeSessionStore } from '../features/music/index.ts';
import { stopAll } from '../lib/lifecycle.ts';
import { stopRedisSubscribers } from './redisSubscribers.ts';

// 단계별 상한의 합(stoppables 포함 8.75초)은 기본 전체 상한 9초보다 작아야 해요.
const SESSION_SAVE_TIMEOUT_MS = 2_000;
const SUBSCRIBER_STOP_TIMEOUT_MS = 1_000;
const FLUSH_TIMEOUT_MS = 750;
const DISCONNECT_TIMEOUT_MS = 500;
const SHARD_RELEASE_TIMEOUT_MS = 500;
const SENTRY_TIMEOUT_MS = 500;

type ShutdownLogger = { info: (msg: string) => unknown; warn: (msg: string) => unknown; error: (msg: string) => unknown };

export interface ShutdownDeps {
	logger: ShutdownLogger;
	container: Partial<Pick<Container, 'audio' | 'redisStore' | 'lavalinkHandler' | 'redisSubscribers' | 'stoppables' | 'db' | 'shardClient'>>;
	client: { destroy: () => Promise<void> };
	getHealthServer: () => Pick<Server, 'close'> | null;
	shardIds: number[] | 'auto';
	closeSentry: (timeoutMs: number) => Promise<unknown>;
	exit: (code: number) => unknown;
	refuseInteractions: () => void;
	timeoutMs: number;
}

const bounded = async (logger: ShutdownLogger, step: string, timeoutMs: number, run: () => Promise<unknown>): Promise<void> => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timedOut = new Promise<'timeout'>((resolve) => {
		timer = setTimeout(() => resolve('timeout'), timeoutMs);
	});
	try {
		if ((await Promise.race([run(), timedOut])) === 'timeout') {
			logger.warn(`Timed out after ${timeoutMs}ms: ${step}; continuing shutdown`);
		}
	} catch (error) {
		logger.error(`Failed to ${step} during shutdown: ${error}`);
	} finally {
		clearTimeout(timer);
	}
};

const releaseShards = ({ logger, container }: ShutdownDeps): void => {
	try {
		container.shardClient?.destroy();
	} catch (error) {
		logger.error(`Shard client destroy failed during shutdown: ${error}`);
	}
};

// 종료 순서가 Lavalink 세션 보존 계약이에요 (세션 저장 → 타이머/구독 정리 → stoppables → 저널 flush → DB/클라이언트 종료 → 샤드 반납 → Redis 종료).
// 샤드는 게이트웨이를 닫은 뒤에 내놓아야 다음 봇과 겹치지 않아요. 매니저가 꺼져 있을 수 있어 Redis에도 남겨요.
// Lavalink 플레이어와 음성 연결은 그대로 둬요. 다시 켜진 봇이 이어받아요 (voiceKeepingStrategy.ts).
const stopServices = async (deps: ShutdownDeps): Promise<void> => {
	const { logger, container, client } = deps;
	try {
		deps.refuseInteractions();
	} catch (error) {
		logger.error(`Failed to refuse new interactions during shutdown: ${error}`);
	}
	const healthServer = deps.getHealthServer();
	if (healthServer) {
		healthServer.close();
		// Keep-alive sockets would otherwise hold the process open.
		(healthServer as { closeAllConnections?: () => void }).closeAllConnections?.();
	}

	const { audio, redisStore, db } = container;
	if (audio && redisStore) {
		await bounded(logger, 'save node sessions', SESSION_SAVE_TIMEOUT_MS, async () => {
			const sessionStore = redisStore.getNodeSessionStore();
			const shardKey = NodeSessionStore.makeShardKey(Array.isArray(deps.shardIds) ? deps.shardIds : [0]);
			for (const node of audio.nodeManager.nodes.values()) {
				if (node.sessionId) {
					const saved = await sessionStore.save(node.id, node.sessionId, shardKey);
					if (saved) {
						logger.info(`Saved session for node ${node.id}: ${node.sessionId}`);
					} else {
						logger.warn(`Session save skipped/failed for node ${node.id} (redis unavailable)`);
					}
				}
			}
		});
	}

	// 타이머가 종료 중 mixer REST/play를 발화하지 않도록 먼저 해제해요.
	try {
		container.lavalinkHandler?.cleanup();
	} catch (error) {
		logger.error(`Lavalink cleanup failed during shutdown: ${error}`);
	}
	if (audio) {
		try {
			audio.removeAllListeners();
		} catch (error) {
			logger.error(`Audio listener cleanup failed during shutdown: ${error}`);
		}
	}
	await bounded(logger, 'stop redis subscribers', SUBSCRIBER_STOP_TIMEOUT_MS, () => stopRedisSubscribers(container.redisSubscribers));
	await stopAll(container.stoppables, logger);
	if (redisStore) {
		await bounded(logger, 'flush pending writes', FLUSH_TIMEOUT_MS, () => redisStore.flushPendingWrites());
	}

	await Promise.all([
		db && bounded(logger, 'disconnect database', DISCONNECT_TIMEOUT_MS, () => db.$disconnect()),
		bounded(logger, 'destroy the gateway client', DISCONNECT_TIMEOUT_MS, () => client.destroy())
	]);

	const releasable = container.shardClient?.getReleasableShards();
	releaseShards(deps);
	if (redisStore) {
		if (releasable) {
			await bounded(logger, 'release shards in redis', SHARD_RELEASE_TIMEOUT_MS, () =>
				redisStore.releaseShards(releasable.instanceId, releasable.shardIds)
			);
		}
		await bounded(logger, 'disconnect redis', DISCONNECT_TIMEOUT_MS, () => redisStore.disconnect());
	}
	await bounded(logger, 'flush Sentry', SENTRY_TIMEOUT_MS, () => deps.closeSentry(SENTRY_TIMEOUT_MS));
};

export const runShutdown = async (deps: ShutdownDeps, signal: string): Promise<void> => {
	const { logger } = deps;
	logger.info(`${signal} received. Shutting down gracefully...`);
	let exited = false;
	const exit = (code: number) => {
		if (exited) return;
		exited = true;
		deps.exit(code);
	};
	const watchdog = setTimeout(() => {
		logger.error(`Shutdown did not finish within ${deps.timeoutMs}ms, exiting`);
		// 곧바로 프로세스가 끝나므로 샤드를 내놓아도 겹치지 않아요. 내놓지 않으면 다음 봇이 인계 시간만큼 기다려요.
		releaseShards(deps);
		exit(1);
	}, deps.timeoutMs);
	await stopServices(deps);
	clearTimeout(watchdog);
	exit(0);
};

export const createShutdownHandler = (deps: ShutdownDeps) => {
	let shutdownStarted = false;
	return async (signal: string): Promise<void> => {
		if (shutdownStarted) return;
		shutdownStarted = true;
		await runShutdown(deps, signal);
	};
};
