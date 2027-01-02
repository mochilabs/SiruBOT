import { captureSentryException } from '@sirubot/utils/sentry';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { CrawlError } from './errors.ts';
import { getLogger } from './logger.ts';

const logger = getLogger('routes');

export function sendError(reply: FastifyReply, error: unknown): FastifyReply {
	if (error instanceof CrawlError) return reply.code(error.status).send({ error: error.code, message: error.message });
	if (error instanceof z.ZodError) {
		const message = error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
		logger.warn(`invalid_params: ${message}`);
		return reply.code(400).send({ error: 'invalid_params', message });
	}
	logger.error(`unhandled route error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
	captureSentryException(error);
	return reply.code(500).send({ error: 'internal_error', message: '일시적 오류. 잠시 후 다시 시도해 주세요.' });
}
