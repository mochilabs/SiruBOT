import { deduped } from '@sirubot/app-kit';
import type { FastifyInstance } from 'fastify';
import { fetchOhaasaRaw } from '../providers/ohaasa.ts';
import { CrawlError } from '../utils/errors.ts';
import { getLogger } from '../utils/logger.ts';
import { sendError } from '../utils/sendError.ts';

const logger = getLogger('ohaasa');

export function registerOhaasaRoutes(fastify: FastifyInstance): void {
	fastify.get('/v1/ohaasa/raw', async (_request, reply) => {
		try {
			const daily = await deduped('ohaasa:raw', fetchOhaasaRaw).catch((error: unknown) => {
				logger.warn(`lookup failed: ${String(error)}`);
				throw new CrawlError(502, 'upstream_failed', '외부 서비스 응답 실패. 잠시 후 다시 시도해 주세요.');
			});
			return reply.send(daily);
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
