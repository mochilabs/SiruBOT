import './instrument.ts';
import * as Sentry from '@sentry/node';
import { registerProcessErrorHandlers } from '@sirubot/utils/sentry';
import { ShardManagerServer } from './server.ts';
import { getLogger } from './utils/logger.ts';
import { getGatewayInfo } from './utils/gateway.ts';
import { validateEnv } from './config/env.ts';

const logger = getLogger('bootstrap');
registerProcessErrorHandlers(logger);
async function main() {
	logger.info('Starting SiruBOT Shard manager...');

	const env = validateEnv();

	try {
		let shardCount: number;

		if (env.SHARD_COUNT === 'auto') {
			logger.info("SHARD_COUNT is set to 'auto', fetching from Discord API...");
			const gatewayInfo = await getGatewayInfo(env.DISCORD_TOKEN);
			if (!gatewayInfo) {
				logger.fatal('Failed to get gateway info, please check your DISCORD_TOKEN');
				process.exit(1);
			}
			logger.debug(`Gateway info: `, gatewayInfo);
			logger.info(`Auto detected shard count: ${gatewayInfo.shards} shards`);
			shardCount = gatewayInfo.shards;
		} else {
			shardCount = env.SHARD_COUNT;
			logger.info(`Using configured shard count: ${shardCount} shards`);
		}

		const shardManager = new ShardManagerServer(shardCount, env.SHARDS_PER_PROCESS, env);
		logger.info('Setting up routes...');
		await shardManager.setupRoutes();

		let shuttingDown = false;
		const gracefulShutdown = async (signal: string) => {
			if (shuttingDown) return;
			shuttingDown = true;
			logger.warn(`Received ${signal}. Starting graceful shutdown...`);

			try {
				try {
					await shardManager.getNotifier().managerStopped();
				} finally {
					await shardManager.stop();
					await Sentry.close(2000);
				}
				logger.info('Shard manager server stopped gracefully');
				process.exit(0);
			} catch (error) {
				logger.error('Error during graceful shutdown:', error);
				process.exit(1);
			}
		};

		process.once('SIGTERM', () => void gracefulShutdown('SIGTERM'));
		process.once('SIGINT', () => void gracefulShutdown('SIGINT'));

		await shardManager.start();
		shardManager.getNotifier().managerStarted(shardCount);
	} catch (error) {
		logger.fatal('Failed to start Shard manager:', error);
		process.exit(1);
	}
}

main().catch((error) => {
	logger.fatal('Fatal error in main:', error);
	process.exit(1);
});
