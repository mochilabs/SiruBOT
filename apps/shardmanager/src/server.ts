import Fastify, { FastifyInstance } from 'fastify';
import path from 'path';
import AutoLoad from '@fastify/autoload';
import WebSocket from '@fastify/websocket';
import { registerAppErrorHandler } from '@sirubot/app-kit';
import { captureSentryException } from '@sirubot/utils/sentry';
import { getLogger } from './utils/logger.ts';
import auth from './plugins/auth.ts';
import { ShardRegistry } from './core/shardRegistry.ts';
import { ShardLedger } from './core/shardLedger.ts';
import { LedgerRedisConnection } from './core/ledgerRedis.ts';
import { DiscordNotifier } from './utils/discordNotifier.ts';
import type { Env } from './config/env.ts';

export class ShardManagerServer {
	private fastify: FastifyInstance;
	private logger: ReturnType<typeof getLogger>;
	private env: Env;
	private port: number;
	private shardCount: number;
	private shardsPerProcess: number;
	private registry: ShardRegistry;
	private notifier: DiscordNotifier;
	private ledger: ShardLedger | null = null;
	private redis: LedgerRedisConnection | null = null;

	constructor(shardCount: number, shardsPerProcess: number, env: Env) {
		this.fastify = Fastify({ logger: false });
		this.logger = getLogger('server');
		this.env = env;
		this.port = env.PORT;
		this.shardCount = shardCount;
		this.shardsPerProcess = shardsPerProcess;
		this.notifier = new DiscordNotifier(env.DISCORD_WEBHOOK_URL);
		const graceMs = Math.max(env.ALLOCATION_GRACE_MS, env.SHARD_HANDOVER_MS);
		this.registry = new ShardRegistry(shardCount, shardsPerProcess, this.notifier, {
			allocationGraceMs: graceMs,
			handoverMs: env.SHARD_HANDOVER_MS
		});
		if (env.REDIS_URL) {
			const redis = new LedgerRedisConnection(env.REDIS_URL);
			this.redis = redis;
			this.ledger = new ShardLedger(this.registry, { getRedis: () => redis.getClient(), handoverMs: env.SHARD_HANDOVER_MS, graceMs });
		} else {
			this.logger.warn('REDIS_URL is not set: shard assignments are forgotten on restart');
		}
	}

	public async setupRoutes() {
		registerAppErrorHandler(this.fastify, { logger: this.logger, onServerError: captureSentryException });

		await auth(this.fastify, this.env);
		this.fastify.decorate<ShardManagerServer, 'manager'>('manager', this);
		// maxPayload: 기본값 100MiB 프레임은 인증된 클라이언트가 메모리로 죽일 수 있어요.
		// 실제 메시지는 작은 JSON(식별·하트비트·상태)뿐이라 64KiB면 충분해요.
		await this.fastify.register(WebSocket, { options: { maxPayload: 64 * 1024 } });
		await this.fastify.register(AutoLoad, {
			dir: path.join(import.meta.dirname, 'routes'),
			dirNameRoutePrefix: true,
			forceESM: true
		});
	}

	public async start() {
		await this.redis?.connect();
		await this.ledger?.start();
		await this.fastify.listen({ port: this.port, host: '0.0.0.0' });
		this.logger.info(`Shard Manager started on 0.0.0.0:${this.port}`);
		this.logger.info(`- Local:     http://localhost:${this.port}`);
		this.logger.info(`- WebSocket: ws://localhost:${this.port}/ws`);
		this.logger.info(`- Shards: ${this.shardCount}, per process: ${this.shardsPerProcess}`);
	}

	public async stop() {
		try {
			this.registry.destroy();
			// 소켓을 닫기 전에 멈춰야 돌고 있는 봇의 기록이 지워지지 않아요.
			await this.ledger?.stop();
			await this.fastify.close();
			await this.redis?.disconnect();
			this.logger.info('Server stopped gracefully');
		} catch (error) {
			this.logger.error(error);
		}
	}

	public getShardCount() {
		return this.shardCount;
	}

	public getRegistry() {
		return this.registry;
	}

	public getLedger() {
		return this.ledger;
	}

	public getNotifier() {
		return this.notifier;
	}

	public getAuthKey(): string | undefined {
		return this.env.AUTH_KEY;
	}
}
