import './instrument.ts';
import * as Sentry from '@sentry/node';
import { registerProcessErrorHandlers } from '@sirubot/utils/sentry';
import { validateEnv } from './config/env.ts';
import { buildServer } from './server.ts';
import { getLogger } from './utils/logger.ts';

const logger = getLogger('bootstrap');

registerProcessErrorHandlers(logger);

async function main(): Promise<void> {
	const env = validateEnv();
	const { fastify, close } = await buildServer(env);

	const shutdown = async (signal: string) => {
		logger.warn(`Received ${signal}, shutting down...`);
		await close();
		await Sentry.close(2000);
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
