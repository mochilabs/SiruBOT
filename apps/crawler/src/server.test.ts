import { describe, expect, it } from 'vitest';
import { buildServer } from './server.ts';

const env = {
	PORT: 0,
	CHART_REFRESH_MINUTES: 60,
	CRAWLER_DATA_DIR: './data',
	OUTBOUND_PROXY_URLS: 'direct',
	LYRICS_LRCLIB_ENABLED: true,
	LYRICS_CAPTIONS_ENABLED: true,
	LYRICS_NETEASE_ENABLED: true,
	LYRICS_LRCMUX_ENABLED: true,
	crawlerAuthKey: 'key'
};

describe('crawler 서버', () => {
	it('키가 없으면 기동하지 않아요', async () => {
		await expect(buildServer({ ...env, crawlerAuthKey: undefined })).rejects.toThrow('fail-closed');
	});

	it('상태 확인만 키 없이 열려 있고, 아직 못 읽은 차트는 503이에요', async () => {
		const { fastify } = await buildServer(env);
		const get = (url: string, authorization?: string) => fastify.inject({ url, headers: authorization ? { authorization } : {} });
		expect((await get('/health')).statusCode).toBe(200);
		expect((await get('/v1/charts/melon')).statusCode).toBe(401);
		expect((await get('/v1/charts/melon', 'key')).statusCode).toBe(503);
		expect((await get('/v1/charts/unknown', 'key')).statusCode).toBe(404);
		await fastify.close();
	});
});
