import Fastify from 'fastify';
import { registerAppErrorHandler } from '@sirubot/app-kit';
import { captureSentryException } from '@sirubot/utils/sentry';
import type { Env } from './config/env.ts';
import { installAuth } from './plugins/auth.ts';
import { configureLyricsProviders } from './providers/lyricsSearch.ts';
import { registerChartRoutes } from './routes/charts.ts';
import { registerFlightRoutes } from './routes/flight.ts';
import { registerHealthRoute } from './routes/health.ts';
import { registerLyricsRoutes } from './routes/lyrics.ts';
import { registerOhaasaRoutes } from './routes/ohaasa.ts';
import { registerStatusRoute } from './routes/status.ts';
import { registerYoutubeRoutes } from './routes/youtube.ts';
import { createChartDb } from './services/chartDb.ts';
import { ChartStore } from './services/chartStore.ts';
import { createApple } from './sources/apple.ts';
import { createGenie } from './sources/genie.ts';
import { melon } from './sources/melon.ts';
import { fetchHtml } from './utils/fetchHtml.ts';
import { getLogger } from './utils/logger.ts';
import { configureOutboundPool } from './utils/proxyPool.ts';

export async function buildServer(env: Env) {
	configureOutboundPool(env.OUTBOUND_PROXY_URLS);
	configureLyricsProviders({
		lrclib: env.LYRICS_LRCLIB_ENABLED,
		captions: env.LYRICS_CAPTIONS_ENABLED,
		netease: env.LYRICS_NETEASE_ENABLED,
		lrcmux: env.LYRICS_LRCMUX_ENABLED
	});

	const fastify = Fastify({ logger: false, genReqId: () => crypto.randomUUID() });
	fastify.addHook('onSend', async (request, reply) => {
		reply.header('x-request-id', request.id);
	});
	registerAppErrorHandler(fastify, { logger: getLogger('server'), onServerError: captureSentryException });
	await installAuth(env.crawlerAuthKey)(fastify);

	const chartDb = env.DATABASE_URL ? createChartDb(env.DATABASE_URL) : null;
	if (!chartDb) getLogger('charts').warn('DATABASE_URL이 없어서 차트를 저장하지 않아요.');
	const charts = new ChartStore({
		sources: [melon, createGenie(), createApple('apple-kr'), createApple('apple-jp'), createApple('apple-us'), createApple('apple-gb')],
		fetchHtml,
		logger: getLogger('charts'),
		refreshMs: env.CHART_REFRESH_MINUTES * 60_000,
		db: chartDb
	});
	fastify.addHook('onClose', async () => {
		charts.stop();
		await chartDb?.close();
	});

	registerHealthRoute(fastify);
	registerStatusRoute(fastify);
	registerYoutubeRoutes(fastify);
	registerLyricsRoutes(fastify);
	registerFlightRoutes(fastify);
	registerOhaasaRoutes(fastify);
	registerChartRoutes(fastify, charts);
	return { fastify, charts };
}
