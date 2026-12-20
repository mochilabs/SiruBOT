import type { FastifyInstance, FastifyReply } from 'fastify';
import { fetchChzzkChannelProfile, searchChzzkChannels } from '../services/chzzkApi.ts';
import type { TwitchApiClient } from '../services/twitchApi.ts';
import { resolveYouTubeChannel } from '../services/youtubeWebSub.ts';
import type { requireAuth } from '../plugins/auth.ts';
import type { FetchFn } from '../utils/fetch.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('socialLookup');

const TWITCH_LOGIN_PATTERN = /^[a-zA-Z0-9_]{4,25}$/;

export interface SocialLookupRouteOptions {
	guard: ReturnType<typeof requireAuth>;
	twitchClient: TwitchApiClient | null;
	fetchFn?: FetchFn;
}

function replyError(reply: FastifyReply, status: number, error: string, message: string) {
	reply.code(status);
	return reply.send({ error, message });
}

function bodyText(body: unknown, field: string): string {
	return String((body as Record<string, unknown> | null | undefined)?.[field] ?? '').trim();
}

export default async function socialLookupRoutes(fastify: FastifyInstance, options: SocialLookupRouteOptions) {
	const { guard, twitchClient, fetchFn } = options;

	fastify.get('/v1/social/chzzk/search', { preHandler: guard }, async (request, reply) => {
		const query = (request.query ?? {}) as Record<string, string | undefined>;
		const keyword = (query.keyword ?? '').trim();
		if (keyword.length < 1 || keyword.length > 50) return replyError(reply, 400, 'invalid_params', '검색어는 1~50자로 입력해 주세요.');
		const offset = Number.parseInt(query.offset ?? '0', 10) || 0;
		const size = Math.min(Math.max(Number.parseInt(query.size ?? '10', 10) || 10, 1), 20);
		try {
			const channels = await searchChzzkChannels(keyword, offset, size, fetchFn);
			return reply.send({ channels });
		} catch (error) {
			logger.warn(error, '[notifier] 치지직 검색 실패');
			return replyError(reply, 502, 'chzzk_search_failed', '치지직을 검색하지 못했어요. 잠시 후 다시 시도해 주세요.');
		}
	});

	fastify.post('/v1/social/chzzk/profile', { preHandler: guard }, async (request, reply) => {
		const channelId = bodyText(request.body, 'channelId');
		if (channelId.length < 8 || channelId.length > 64) {
			return replyError(reply, 400, 'invalid_params', '치지직 채널 ID 형식이 올바르지 않아요.');
		}
		try {
			const channel = await fetchChzzkChannelProfile(channelId, fetchFn);
			if (!channel) return replyError(reply, 404, 'chzzk_channel_not_found', '치지직 채널을 찾을 수 없어요.');
			return reply.send({ channel });
		} catch (error) {
			logger.warn(error, '[notifier] 치지직 프로필 조회 실패');
			return replyError(reply, 502, 'chzzk_profile_failed', '치지직 채널을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
		}
	});

	fastify.post('/v1/social/youtube/resolve', { preHandler: guard }, async (request, reply) => {
		const input = bodyText(request.body, 'input');
		if (input.length < 1 || input.length > 200) {
			return replyError(reply, 400, 'invalid_params', '유튜브 채널은 1~200자로 입력해 주세요.');
		}
		try {
			const channel = await resolveYouTubeChannel(input, fetchFn);
			if (!channel.channelId) return replyError(reply, 404, 'youtube_channel_not_found', '유튜브 채널을 찾을 수 없어요.');
			return reply.send({ channelId: channel.channelId, channelName: channel.channelName });
		} catch (error) {
			logger.warn(error, '[notifier] 유튜브 채널 해석 실패');
			return replyError(reply, 502, 'youtube_resolve_failed', '유튜브 채널을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
		}
	});

	fastify.post('/v1/social/twitch/resolve', { preHandler: guard }, async (request, reply) => {
		const login = bodyText(request.body, 'login');
		if (!TWITCH_LOGIN_PATTERN.test(login)) return replyError(reply, 400, 'invalid_params', '트위치 로그인 아이디 형식이 아니에요.');
		if (!twitchClient) return replyError(reply, 503, 'twitch_not_configured', '트위치 연동이 설정되지 않았어요.');
		try {
			const user = await twitchClient.getTwitchUser(login);
			if (!user) return replyError(reply, 404, 'twitch_user_not_found', '트위치 사용자를 찾을 수 없어요.');
			return reply.send({ id: user.id, login: user.login, displayName: user.displayName });
		} catch (error) {
			logger.warn(error, '[notifier] 트위치 사용자 해석 실패');
			return replyError(reply, 502, 'twitch_resolve_failed', '트위치 사용자를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
		}
	});
}
