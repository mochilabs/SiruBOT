import type { FastifyInstance } from 'fastify';
import { playlistImportBodySchema } from '@sirubot/utils';
import { requestPlaylistImport } from '../services/playlistImportHub.ts';
import { metrics } from '../utils/metrics.ts';
import { replyBotRelayFailure, sendError } from './common.ts';

export function registerPlaylistImportRoutes(fastify: FastifyInstance): void {
	fastify.post('/v1/internal/playlists/import', async (request, reply) => {
		try {
			const body = playlistImportBodySchema.parse(request.body ?? {});
			metrics.request('/v1/internal/playlists/import');
			const outcome = await requestPlaylistImport({ requestId: crypto.randomUUID(), ...body });
			if (outcome.ok) return reply.send({ ok: true, result: outcome.result });
			if (outcome.reason === 'timeout') {
				// The bot may still finish after this, so the shared "bot did not answer, try again" text would invite a second copy.
				return reply.code(502).send({
					error: 'bot_timeout',
					message: '가져오기 결과를 제때 받지 못했어요. 잠시 후 목록에 곡이 들어왔는지 먼저 확인해 주세요.'
				});
			}
			return replyBotRelayFailure(reply, outcome.reason, {
				code: outcome.code ?? 'playlist_import_rejected',
				message: outcome.message,
				fallback: '플레이리스트를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.'
			});
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
