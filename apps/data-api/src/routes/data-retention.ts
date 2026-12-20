import type { FastifyInstance } from 'fastify';
import { getDb } from '../services/db.ts';
import { purgeGuildData, type GuildPurgeDeps } from '../services/dataRetention.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('data-retention');
const SNOWFLAKE = /^\d{17,20}$/;

export function registerDataRetentionRoutes(fastify: FastifyInstance, deps: GuildPurgeDeps): void {
	fastify.delete<{ Params: { guildId: string } }>('/v1/guilds/:guildId/data', async (request, reply) => {
		const { guildId } = request.params;
		if (!SNOWFLAKE.test(guildId)) return reply.code(400).send({ error: 'invalid_params', message: '서버 ID 형식이 올바르지 않아요.' });
		const db = getDb();
		if (!db) return reply.code(503).send({ error: 'db_unavailable', message: '데이터베이스에 연결할 수 없어요.' });
		try {
			const result = await purgeGuildData(db, guildId, deps);
			return reply.send({ ok: true, ...result });
		} catch (error) {
			logger.error(`서버 데이터 정리 실패 (guild ${guildId}): ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
			return reply.code(502).send({
				error: 'purge_failed',
				message: '서버 데이터를 모두 지우지 못했어요. 잠시 후 다시 시도해 주세요.'
			});
		}
	});
}
