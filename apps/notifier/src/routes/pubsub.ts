import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PrismaClient } from '@sirubot/prisma';
import { CALLBACK_ACCEPT_TIMEOUT_MS, type SocialDispatcher } from '../services/dispatcher.ts';
import { parseYouTubeAtomFeed, verifyWebSubSignature } from '../services/youtubeWebSub.ts';
import { getLogger } from '../utils/logger.ts';
import { withDeadline } from '../utils/withDeadline.ts';

const logger = getLogger('pubsub');

const CHANNEL_ID_PATTERN = /^[\w-]{1,64}$/;

function parseYouTubeTopicChannelId(topic: string | undefined): string | null {
	if (!topic) return null;
	let url: URL;
	try {
		url = new URL(topic);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' || url.hostname !== 'www.youtube.com' || url.pathname !== '/feeds/videos.xml') {
		return null;
	}
	const channelId = url.searchParams.get('channel_id')?.trim();
	return channelId && CHANNEL_ID_PATTERN.test(channelId) ? channelId : null;
}

export default async function pubsubRoutes(
	fastify: FastifyInstance,
	options: { dispatcher: SocialDispatcher; hubSecret: string; getDb: () => PrismaClient | null }
): Promise<void> {
	fastify.get('/pubsub/youtube', async (request: FastifyRequest, reply: FastifyReply) => {
		if (!options.hubSecret) return reply.code(403).send({ error: 'WebSub 푸시가 비활성 상태예요.' });
		const query = (request.query ?? {}) as Record<string, string | undefined>;
		if (query['hub.mode'] !== 'subscribe') {
			return reply.code(403).send({ error: '지원하지 않는 hub.mode예요.' });
		}
		const challenge = query['hub.challenge'];
		if (!challenge) return reply.code(400).send({ error: 'hub.challenge 파라미터가 없어요.' });
		const channelId = parseYouTubeTopicChannelId(query['hub.topic']);
		if (!channelId) return reply.code(400).send({ error: 'hub.topic 파라미터가 올바르지 않아요.' });
		const db = options.getDb();
		if (!db) return reply.code(503).send({ error: 'DB 연결이 없어요.' });
		const subscription = await db.socialSubscription.findFirst({
			where: { platform: 'youtube', sourcePlatformId: channelId, status: 'active' },
			select: { id: true }
		});
		if (!subscription) return reply.code(404).send({ error: '구독을 찾지 못했어요.' });
		return reply.code(200).type('text/plain').send(challenge);
	});

	// 조회와 기록까지만 기다려요. 웹훅 전송까지 기다리면 hub 타임아웃(구독 취소)에 걸릴 수 있어요.
	fastify.post('/pubsub/youtube', async (request: FastifyRequest, reply: FastifyReply) => {
		if (!options.hubSecret) return reply.code(403).send({ error: 'WebSub 푸시가 비활성 상태예요.' });
		const raw = typeof request.body === 'string' ? request.body : '';
		const signature = request.headers['x-hub-signature'];
		const header = Array.isArray(signature) ? signature[0] : signature;
		if (!verifyWebSubSignature(raw, header, options.hubSecret)) {
			return reply.code(403).send({ error: '서명 검증에 실패했어요.' });
		}
		const { events } = parseYouTubeAtomFeed(raw);
		const acceptAll = async () => {
			for (const event of events) await options.dispatcher.accept(event);
		};
		try {
			await withDeadline(acceptAll(), CALLBACK_ACCEPT_TIMEOUT_MS);
		} catch (error) {
			logger.warn('WebSub 알림 접수 실패:', String(error));
			return reply.code(503).send({ error: '알림을 접수하지 못했어요. 다시 보내 주세요.' });
		}
		return reply.code(200).send({ ok: true });
	});
}
