import { initSentry, registerProcessErrorHandlers } from '@sirubot/utils/sentry';
import { validateEnv } from './config/env.ts';
import { buildServer } from './server.ts';
import { getLogger } from './utils/logger.ts';

const logger = getLogger('bootstrap');

initSentry({ service: 'crawler' });
registerProcessErrorHandlers(logger);

async function main(): Promise<void> {
	const env = validateEnv();
	const { fastify, charts } = await buildServer(env);

	const close = () => void fastify.close().then(() => process.exit(0));
	process.on('SIGINT', close);
	process.on('SIGTERM', close);

	await fastify.listen({ port: env.PORT, host: '0.0.0.0' });
	logger.info(`crawler가 ${env.PORT} 포트에서 들었어요.`);
	await charts.start();
}

void main().catch((error) => {
	logger.error('crawler 기동에 실패했어요:', error);
	process.exit(1);
});
