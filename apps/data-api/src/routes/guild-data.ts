import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
	GUILD_SETTINGS_INVALIDATE_CHANNEL,
	BOT_PROFILE_SET_CHANNEL,
	MEMBER_GREETING_SEND_CHANNEL,
	PENDING_PAYLOAD_TTL_SECONDS,
	botProfilePendingKey,
	guildSettingsInvalidateChangedKeysSchema,
	guildSettingsInvalidateReasonSchema,
	memberGreetingPendingKey,
	onboardingIntentsSetEvent,
	redisIdSchema
} from '@sirubot/utils';
import { resolveRedisSigning, wrapRedisMessage } from '@sirubot/utils/redisEnvelope';
import { sharedCache } from '../utils/cache.ts';
import { metrics } from '../utils/metrics.ts';
import { sendError, guildIdParams, playerUserIdSchema, replyBotRelayFailure, type ReplySink } from './common.ts';
import { DataApiError } from './serveCached.ts';
import { getBotProfile, botProfileHubStatus, refreshBotProfile } from '../services/botProfileHub.ts';
import { getGreetingTestResult } from '../services/memberGreetingHub.ts';
import { requestGuildData, type GuildDataFailureReason } from '../services/guildDataHub.ts';
import { readGuildMirror } from '../services/guildMirror.ts';
import { requestJtcSetup, type JtcSetupResult } from '../services/jtcSetupHub.ts';
import { requestSecurity } from '../services/securityHub.ts';
import { securityRequestSchema } from '@sirubot/utils/security';

function replyGuildDataFailure(reply: ReplySink, reason: GuildDataFailureReason, message?: string, code?: string): unknown {
	return replyBotRelayFailure(reply, reason, {
		code: code ?? 'guild_data_rejected',
		message,
		fallback: '시루가 서버 데이터를 불러오지 못했어요.'
	});
}

function requireRedisClient(reply: ReplySink, message: string): NonNullable<ReturnType<typeof sharedCache.getClient>> | null {
	const client = sharedCache.getClient();
	if (!client) {
		reply.code(503).send({ error: 'redis_unavailable', message });
		return null;
	}
	return client;
}

async function claimPendingSlot(
	client: NonNullable<ReturnType<typeof sharedCache.getClient>>,
	key: string,
	payload: string,
	ttlSeconds: number,
	conflict: { code: string; message: string }
): Promise<void> {
	const acquired = await client.set(key, payload, { EX: ttlSeconds, NX: true });
	if (acquired === null) throw new DataApiError(409, conflict.code, conflict.message);
}

async function publishAfterClaim(
	client: NonNullable<ReturnType<typeof sharedCache.getClient>>,
	pendingKey: string,
	channel: string,
	message: string
): Promise<void> {
	try {
		await client.publish(channel, message);
	} catch (error) {
		await client.del(pendingKey).catch(() => null);
		throw error;
	}
}

export function registerGuildDataRoutes(fastify: FastifyInstance): void {
	const redisSigning = resolveRedisSigning(process.env);

	fastify.get('/v1/bot-profile/:guildId', async (request, reply) => {
		try {
			const { guildId } = guildIdParams.parse(request.params);
			const refreshed = await refreshBotProfile(guildId);
			return reply.send({
				profile: getBotProfile(guildId),
				hub: botProfileHubStatus(),
				refreshFailed: !refreshed
			});
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const invalidateSchema = z.object({
		guildId: redisIdSchema,
		reason: guildSettingsInvalidateReasonSchema.optional(),
		changedKeys: guildSettingsInvalidateChangedKeysSchema.optional()
	});
	fastify.post('/v1/internal/guild-settings/invalidate', async (request, reply) => {
		try {
			const { guildId, reason, changedKeys } = invalidateSchema.parse(request.body);
			const client = requireRedisClient(reply, '지금은 설정을 동기화할 수 없어요. 잠시 후 다시 시도해 주세요.');
			if (!client) return reply;
			const payload: Record<string, unknown> = { guildId };
			if (reason) payload.reason = reason;
			if (changedKeys && changedKeys.length > 0) payload.changedKeys = changedKeys;
			await client.publish(GUILD_SETTINGS_INVALIDATE_CHANNEL, wrapRedisMessage(redisSigning, GUILD_SETTINGS_INVALIDATE_CHANNEL, payload));
			metrics.request('guild-settings-invalidate');
			return reply.send({ ok: true });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const jtcSetupRequestBody = z.object({
		guildId: redisIdSchema,
		userId: playerUserIdSchema,
		categoryId: redisIdSchema,
		markerChannelName: z.string().trim().min(1).max(100).optional()
	});

	function replyJtcSetupResult(reply: ReplySink, result: JtcSetupResult): unknown {
		if (result.ok) {
			return reply.send({ ok: true, markerChannelId: result.markerChannelId ?? null });
		}
		return replyBotRelayFailure(reply, result.reason, {
			code: result.code ?? 'jtc_setup_rejected',
			message: result.message,
			fallback: '임시방 채널을 준비하지 못했어요. 잠시 후 다시 시도해 주세요.'
		});
	}

	fastify.post('/v1/internal/jtc/setup', async (request, reply) => {
		try {
			const { guildId, userId, categoryId, markerChannelName } = jtcSetupRequestBody.parse(request.body);
			const result = await requestJtcSetup({
				requestId: crypto.randomUUID(),
				guildId,
				userId,
				categoryId,
				...(markerChannelName ? { markerChannelName } : {})
			});
			metrics.request('jtc-setup');
			return replyJtcSetupResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const securityBody = securityRequestSchema.omit({ requestId: true });

	fastify.post('/v1/internal/security', async (request, reply) => {
		try {
			const result = await requestSecurity({ requestId: crypto.randomUUID(), ...securityBody.parse(request.body) });
			metrics.request('security');
			if (result.ok) return reply.send({ ok: true, status: result.status });
			return replyBotRelayFailure(reply, result.reason, {
				code: 'security_rejected',
				message: result.message,
				fallback: '보안 설정을 시루에게 전하지 못했어요. 잠시 후 다시 시도해 주세요.'
			});
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const botProfileSetSchema = z
		.object({
			guildId: redisIdSchema,
			nickname: z.string().max(32).nullable().optional(),
			avatar: z.union([z.string().startsWith('data:image/').max(5_500_000), z.null()]).optional(),
			banner: z.union([z.string().startsWith('data:image/').max(5_500_000), z.null()]).optional()
		})
		.refine((body) => 'nickname' in body || 'avatar' in body || 'banner' in body, { message: '변경할 프로필 항목이 없어요.' });

	fastify.post('/v1/internal/bot-profile/set', { bodyLimit: 8 * 1024 * 1024 }, async (request, reply) => {
		try {
			const body = botProfileSetSchema.parse(request.body);
			const guildId = body.guildId;
			const payload: Record<string, string | null> = {};
			if ('nickname' in body && body.nickname !== undefined) {
				const nickname = body.nickname === null ? null : body.nickname.trim();
				payload.nickname = nickname !== null && nickname.length > 0 ? nickname : null;
			}
			if ('avatar' in body && body.avatar !== undefined) {
				payload.avatar = body.avatar;
			}
			if ('banner' in body && body.banner !== undefined) {
				payload.banner = body.banner;
			}

			const client = requireRedisClient(reply, '지금은 봇 프로필을 적용할 수 없어요. 잠시 후 다시 시도해 주세요.');
			if (!client) return reply;
			const pendingKey = botProfilePendingKey(guildId);
			// Reject concurrent updates with 409 before the bot consumes the NX pending key.
			await claimPendingSlot(client, pendingKey, wrapRedisMessage(redisSigning, pendingKey, payload), PENDING_PAYLOAD_TTL_SECONDS, {
				code: 'bot_profile_pending_conflict',
				message: '이전 프로필 적용 처리 중. 잠시 후 다시 시도해 주세요.'
			});
			await publishAfterClaim(
				client,
				pendingKey,
				BOT_PROFILE_SET_CHANNEL,
				wrapRedisMessage(redisSigning, BOT_PROFILE_SET_CHANNEL, { guildId })
			);
			metrics.request('bot-profile-set');
			return reply.send({ ok: true });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const greetingSendSchema = z.object({
		guildId: redisIdSchema,
		kind: z.enum(['welcome', 'goodbye']),
		userId: redisIdSchema
	});

	fastify.post('/v1/internal/greeting/send', async (request, reply) => {
		try {
			const body = greetingSendSchema.parse(request.body);
			const client = requireRedisClient(reply, '지금은 테스트 메시지를 보낼 수 없어요. 잠시 후 다시 시도해 주세요.');
			if (!client) return reply;
			const requestId = crypto.randomUUID();
			const pendingKey = memberGreetingPendingKey(body.guildId);
			// Reject concurrent sends with 409; overwriting would drop the first requestId's reply.
			await claimPendingSlot(
				client,
				pendingKey,
				wrapRedisMessage(redisSigning, pendingKey, { kind: body.kind, userId: body.userId, requestId }),
				PENDING_PAYLOAD_TTL_SECONDS,
				{ code: 'greeting_pending_conflict', message: '이전 테스트 메시지를 보내는 중이에요. 잠시 후 다시 시도해 주세요.' }
			);
			await publishAfterClaim(
				client,
				pendingKey,
				MEMBER_GREETING_SEND_CHANNEL,
				wrapRedisMessage(redisSigning, MEMBER_GREETING_SEND_CHANNEL, { guildId: body.guildId, requestId })
			);
			metrics.request('greeting-send');
			return reply.send({ ok: true, requestId });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const onboardingIntentsBody = z.object({
		intents: z.array(z.string().max(32)).max(8)
	});
	const onboardingGuildParams = z.object({ guildId: z.string().regex(/^\d{17,20}$/, '올바른 ID 형식이 아니에요.') });

	fastify.post('/v1/guilds/:guildId/onboarding/intents', async (request, reply) => {
		try {
			const { guildId } = onboardingGuildParams.parse(request.params);
			const { intents } = onboardingIntentsBody.parse(request.body);
			const client = requireRedisClient(reply, '지금은 온보딩 목적을 저장할 수 없어요. 잠시 후 다시 시도해 주세요.');
			if (!client) return reply;
			const payload = onboardingIntentsSetEvent.schema.parse({ guildId, intents });
			await client.publish(onboardingIntentsSetEvent.channel, wrapRedisMessage(redisSigning, onboardingIntentsSetEvent.channel, payload));
			metrics.request('onboarding-intents-set');
			return reply.code(204).send();
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/greeting/state/:guildId', async (request, reply) => {
		try {
			const { guildId } = guildIdParams.parse(request.params);
			return reply.send(getGreetingTestResult(guildId));
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const registerGuildListRoute = (path: string, kind: 'channels' | 'roles') => {
		fastify.get(path, async (request, reply) => {
			try {
				const { guildId } = guildIdParams.parse(request.params);
				const mirrored = await readGuildMirror(guildId, kind, redisSigning);
				if (mirrored) {
					metrics.request(`guild-mirror-${kind}`);
					return reply.send({ [kind]: mirrored });
				}
				const result = await requestGuildData(guildId, kind);
				if (!result.ok) return replyGuildDataFailure(reply, result.reason, result.message, result.code);
				metrics.request(`guild-data-${kind}`);
				return reply.send({ [kind]: result[kind] ?? [] });
			} catch (error) {
				return sendError(reply, error);
			}
		});
	};
	registerGuildListRoute('/v1/guilds/:guildId/channels', 'channels');
	registerGuildListRoute('/v1/guilds/:guildId/roles', 'roles');

	const membersQuery = z.object({ userIds: z.string().trim().min(1).max(400) });
	fastify.get('/v1/guilds/:guildId/members', async (request, reply) => {
		try {
			const { guildId } = guildIdParams.parse(request.params);
			const { userIds } = membersQuery.parse(request.query);
			const parsedUserIds = z.array(redisIdSchema).min(1).max(10).parse(userIds.split(','));
			const result = await requestGuildData(guildId, 'members', parsedUserIds);
			if (!result.ok) return replyGuildDataFailure(reply, result.reason, result.message, result.code);
			metrics.request('guild-data-members');
			return reply.send({ members: result.members ?? [] });
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
