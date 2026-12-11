import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { redisIdSchema } from '@sirubot/utils';
import { metrics } from '../utils/metrics.ts';
import { requestTicketClose } from '../services/ticketHub.ts';
import { replyBotRelayFailure, sendError } from './common.ts';

const ticketCloseBodySchema = z.object({
	guildId: redisIdSchema,
	ticketId: z.string().min(1).max(64),
	userId: z.string().regex(/^\d{17,20}$/, 'userId는 Discord 유저 ID 형식이어야 해요.'),
	reason: z.string().trim().max(200).optional()
});

export function registerTicketRoutes(fastify: FastifyInstance): void {
	fastify.post('/v1/internal/ticket/close', async (request, reply) => {
		try {
			const body = ticketCloseBodySchema.parse(request.body ?? {});
			metrics.request('/v1/internal/ticket/close');
			const result = await requestTicketClose({ requestId: crypto.randomUUID(), ...body });
			if (!result.ok) {
				return replyBotRelayFailure(reply, result.reason, {
					code: result.code ?? 'ticket_close_rejected',
					message: result.message,
					fallback: '티켓 마감 요청을 처리하지 못했어요.'
				});
			}
			return reply.send({ ok: true });
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
