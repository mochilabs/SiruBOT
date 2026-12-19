import type { FastifyInstance, FastifyReply } from 'fastify';
import type { PrismaClient } from '@sirubot/prisma';
import { socialSubscriptionCreateSchema, socialSubscriptionUpdateSchema } from '@sirubot/utils';
import { snowflakeSchema } from '@sirubot/utils/snowflake';
import { requireAuth } from '../plugins/auth.ts';
import type { NotifierRedis } from '../services/redis.ts';
import { SecretStorage } from '../services/secretStorage.ts';
import { SocialSubscriptionService } from '../services/subscriptionService.ts';
import type { TwitchApiClient } from '../services/twitchApi.ts';
import type { SocialWebhookHub } from '../services/webhookHub.ts';
import type { FetchFn } from '../utils/fetch.ts';

const SUBSCRIPTION_ID_PATTERN = /^[0-9a-f-]{36}$/i;

const subscriptionCreateSchema = socialSubscriptionCreateSchema.extend({
	guildId: snowflakeSchema,
	targetChannelId: snowflakeSchema
});

type GuildParams = { Params: { guildId: string } };
type SubscriptionParams = { Params: { guildId: string; id: string } };

export interface SocialRouteOptions {
	guard: ReturnType<typeof requireAuth>;
	getDb: () => PrismaClient | null;
	hub: SocialWebhookHub;
	twitchClient: TwitchApiClient | null;
	redis: NotifierRedis;
	secretStorage?: SecretStorage;
	fetchFn?: FetchFn;
}

function replyError(reply: FastifyReply, status: number, error: string, message: string) {
	reply.code(status);
	return reply.send({ error, message });
}

function replyInvalidParams(reply: FastifyReply, message: string) {
	return replyError(reply, 400, 'invalid_params', message);
}

function replyDbUnavailable(reply: FastifyReply) {
	return replyError(reply, 503, 'db_unavailable', '알림 데이터베이스에 연결할 수 없어요.');
}

function isValidGuildId(guildId: string): boolean {
	return snowflakeSchema.safeParse(guildId).success;
}

function subscriptionParamsError(guildId: string, id: string): string | null {
	if (!isValidGuildId(guildId)) return '서버 ID 형식이 올바르지 않아요.';
	if (!SUBSCRIPTION_ID_PATTERN.test(id)) return '구독 ID 형식이 올바르지 않아요.';
	return null;
}

export default async function subscriptionRoutes(fastify: FastifyInstance, options: SocialRouteOptions) {
	const { guard, getDb, hub, twitchClient, redis, fetchFn } = options;
	const service = new SocialSubscriptionService({
		hub,
		twitchClient,
		redis,
		secretStorage: options.secretStorage ?? new SecretStorage({}),
		fetchFn
	});

	fastify.get<GuildParams>('/v1/guilds/:guildId/social/subscriptions', { preHandler: guard }, async (request, reply) => {
		const { guildId } = request.params;
		if (!isValidGuildId(guildId)) return replyInvalidParams(reply, '서버 ID 형식이 올바르지 않아요.');
		const db = getDb();
		if (!db) return replyDbUnavailable(reply);
		const subscriptions = await service.list(db, guildId);
		return reply.send({ subscriptions });
	});

	fastify.post<GuildParams>('/v1/guilds/:guildId/social/subscriptions', { preHandler: guard }, async (request, reply) => {
		const { guildId } = request.params;
		const rawBody = typeof request.body === 'object' && request.body !== null ? request.body : {};
		const body = subscriptionCreateSchema.parse({ ...rawBody, guildId });
		const db = getDb();
		if (!db) return replyDbUnavailable(reply);

		const result = await service.create(db, guildId, body);
		if (!result.ok) return replyError(reply, result.status, result.error, result.message);
		return reply.send({ subscription: result.subscription });
	});

	fastify.patch<SubscriptionParams>('/v1/guilds/:guildId/social/subscriptions/:id', { preHandler: guard }, async (request, reply) => {
		const { guildId, id } = request.params;
		const paramsError = subscriptionParamsError(guildId, id);
		if (paramsError) return replyInvalidParams(reply, paramsError);
		const data = socialSubscriptionUpdateSchema.parse(request.body ?? {});

		const db = getDb();
		if (!db) return replyDbUnavailable(reply);
		const result = await service.update(db, guildId, id, data);
		if (!result.ok) return replyError(reply, result.status, result.error, result.message);
		return reply.send({ subscription: result.subscription });
	});

	fastify.delete<SubscriptionParams>('/v1/guilds/:guildId/social/subscriptions/:id', { preHandler: guard }, async (request, reply) => {
		const { guildId, id } = request.params;
		const paramsError = subscriptionParamsError(guildId, id);
		if (paramsError) return replyInvalidParams(reply, paramsError);
		const db = getDb();
		if (!db) return replyDbUnavailable(reply);
		const result = await service.remove(db, guildId, id);
		if (!result.ok) return replyError(reply, result.status, result.error, result.message);
		return reply.send({ ok: true });
	});

	fastify.delete<GuildParams>('/v1/guilds/:guildId/social/subscriptions', { preHandler: guard }, async (request, reply) => {
		const { guildId } = request.params;
		if (!isValidGuildId(guildId)) return replyInvalidParams(reply, '서버 ID 형식이 올바르지 않아요.');
		const db = getDb();
		if (!db) return replyDbUnavailable(reply);
		const { deleted } = await service.removeAllForGuild(db, guildId);
		return reply.send({ ok: true, deleted });
	});
}
