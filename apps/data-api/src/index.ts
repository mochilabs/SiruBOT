import './instrument.ts';
import * as Sentry from '@sentry/node';
import { registerProcessErrorHandlers } from '@sirubot/utils/sentry';
import { validateEnv } from './config/env.ts';
import { buildServer } from './server.ts';
import { getLogger } from './utils/logger.ts';

const logger = getLogger('bootstrap');

const SENTRY_FLUSH_MS = 500;

registerProcessErrorHandlers(logger);

async function main(): Promise<void> {
	const env = validateEnv();
	const { fastify, close } = await buildServer(env);

	let shuttingDown = false;
	const shutdown = async (signal: string) => {
		if (shuttingDown) return;
		shuttingDown = true;
		logger.warn(`Received ${signal}, shutting down...`);
		setTimeout(() => {
			logger.error(`Shutdown did not finish within ${env.SHUTDOWN_TIMEOUT_MS}ms, exiting`);
			process.exit(1);
		}, env.SHUTDOWN_TIMEOUT_MS).unref();
		await close();
		await Sentry.close(SENTRY_FLUSH_MS);
		process.exit(0);
	};
	process.on('SIGTERM', () => void shutdown('SIGTERM'));
	process.on('SIGINT', () => void shutdown('SIGINT'));

	await fastify.listen({ port: env.PORT, host: '0.0.0.0' });
	logger.info(`data-api listening on :${env.PORT} (redis: ${env.REDIS_URL ? 'shared' : 'memory-only'})`);
}

void main().catch((error) => {
	logger.error('Failed to start data-api:', String(error));
	process.exit(1);
});
