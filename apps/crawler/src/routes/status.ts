import { inflightCount } from '@sirubot/app-kit';
import type { FastifyInstance } from 'fastify';
import { enabledLyricsProviders, lyricsBreaker } from '../providers/lyricsSearch.ts';
import { outboundPool } from '../utils/proxyPool.ts';
import { breaker } from '../utils/serveCached.ts';

export function registerStatusRoute(fastify: FastifyInstance): void {
	fastify.get('/v1/status', async () => ({
		ok: true,
		inflight: inflightCount(),
		breakers: { ...breaker.snapshot(), ...lyricsBreaker.snapshot() },
		outbound: outboundPool().snapshot(),
		lyricsProviders: enabledLyricsProviders()
	}));
}
