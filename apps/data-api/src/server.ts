import Fastify from 'fastify';
import { registerAppErrorHandler } from '@sirubot/app-kit';
import { captureSentryException } from '@sirubot/utils/sentry';
import type { Env } from './config/env.ts';
import auth from './plugins/auth.ts';
import { sharedCache } from './utils/cache.ts';
import { getLogger } from './utils/logger.ts';
import { OpenAICompatClient } from './providers/openaiCompat.ts';
import { OpenAICompatTranslationProvider } from './providers/translate.ts';
import { registerRoutes } from './routes/index.ts';
import { getCardRenderer } from './renderers/shared/takumiKit.tsx';
import { startOhaasaScheduler } from './services/ohaasaScheduler.ts';
import { connectDb, disconnectDb, getDb } from './services/db.ts';
import { startMemoryTidyScheduler } from './services/memoryTidy.ts';
import { createIsrcProviders, IsrcEnricher, startIsrcEnrichScheduler } from './services/isrcEnricher.ts';
import { startPlayerHub, stopPlayerHub } from './services/playerHub.ts';
import { startBotProfileHub, stopBotProfileHub } from './services/botProfileHub.ts';
import { startMemberGreetingHub, stopMemberGreetingHub } from './services/memberGreetingHub.ts';
import { startGuildDataHub, stopGuildDataHub } from './services/guildDataHub.ts';
import { startPlayerWebHub, stopPlayerWebHub } from './services/playerWebHub.ts';
import { startPlaylistImportHub, stopPlaylistImportHub } from './services/playlistImportHub.ts';
import { startJtcSetupHub, stopJtcSetupHub } from './services/jtcSetupHub.ts';
import { startSecurityTrapHub, stopSecurityTrapHub } from './services/securityTrapHub.ts';
import { startBotAdminHub, stopBotAdminHub } from './services/botAdminHub.ts';
import { startGiveawayHub, stopGiveawayHub } from './services/giveawayHub.ts';
import { startPanelHub, stopPanelHub } from './services/panelHub.ts';
import { startTicketHub, stopTicketHub } from './services/ticketHub.ts';
import { configureLyricsProviders } from './providers/lyricsSearch.ts';
import { configureOutboundPool } from './utils/proxyPool.ts';
import { deriveKeyFromSecret } from '@sirubot/utils/secretBox';
import { Prisma } from '@sirubot/prisma';
import { ChannelChatHistoryStore, UserMemoryStore, type ChannelChatHistoryDb, type UserMemoryDb } from '@sirubot/utils/privateData';
import { createGuildPurgeDeps, startDataRetentionScheduler } from './services/dataRetention.ts';
import { createClose } from './shutdown.ts';

const HUBS: { start: (redisUrl: string | undefined) => Promise<void>; stop: () => Promise<void> }[] = [
	{ start: startPlayerHub, stop: stopPlayerHub },
	{ start: startBotProfileHub, stop: stopBotProfileHub },
	{ start: startMemberGreetingHub, stop: stopMemberGreetingHub },
	{ start: startGuildDataHub, stop: stopGuildDataHub },
	{ start: startPlayerWebHub, stop: stopPlayerWebHub },
	{ start: startPlaylistImportHub, stop: stopPlaylistImportHub },
	{ start: startJtcSetupHub, stop: stopJtcSetupHub },
	{ start: startSecurityTrapHub, stop: stopSecurityTrapHub },
	{ start: startBotAdminHub, stop: stopBotAdminHub },
	{ start: startPanelHub, stop: stopPanelHub },
	{ start: startGiveawayHub, stop: stopGiveawayHub },
	{ start: startTicketHub, stop: stopTicketHub }
];

export async function buildServer(env: Env) {
	const logger = getLogger('server');

	await sharedCache.connect(env.REDIS_URL);
	configureOutboundPool(env.OUTBOUND_PROXY_URLS);
	configureLyricsProviders({
		lrclib: env.LYRICS_LRCLIB_ENABLED,
		captions: env.LYRICS_CAPTIONS_ENABLED,
		netease: env.LYRICS_NETEASE_ENABLED,
		lrcmux: env.LYRICS_LRCMUX_ENABLED
	});
	// Each start gives up waiting after a moment and keeps retrying, so Redis being down never blocks listen().
	await Promise.all(HUBS.map((hub) => hub.start(env.REDIS_URL)));

	await getCardRenderer();

	const translationProvider = new OpenAICompatTranslationProvider(
		env.OPENAI_COMPATIBLE_API_URL.replace(/\/+$/, ''),
		(env.OPENAI_API_KEY ?? '').trim(),
		env.TRANSLATION_MODEL
	);
	if (!translationProvider.available) {
		logger.warn('Translation provider not configured, serving raw horoscopes (translated:false)');
	}
	const draftProvider = new OpenAICompatClient(
		env.OPENAI_COMPATIBLE_API_URL.replace(/\/+$/, ''),
		(env.OPENAI_API_KEY ?? '').trim(),
		env.CUSTOM_COMMAND_DRAFT_MODEL ?? env.TRANSLATION_MODEL
	);

	const fastify = Fastify({
		logger: false,
		genReqId: () => crypto.randomUUID()
	});
	fastify.addHook('onSend', async (request, reply) => {
		reply.header('x-request-id', request.id);
	});
	registerAppErrorHandler(fastify, { logger, onServerError: captureSentryException });

	const guildPurge = createGuildPurgeDeps({
		storageUrl: env.STORAGE_URL,
		storageAuthKey: env.storageAuthKey,
		notifierUrl: env.NOTIFIER_URL,
		notifierAuthKey: env.notifierAuthKey
	});
	const transcriptKeys = {
		primary: deriveKeyFromSecret(env.DATA_ENCRYPTION_KEY),
		candidates: [env.DATA_ENCRYPTION_KEY, env.DATA_ENCRYPTION_KEY_PREVIOUS].map(deriveKeyFromSecret)
	};

	// register() encapsulates hooks away from root routes; invoke directly like shardmanager.
	await auth(fastify, env.dataApiAuthKey);
	await registerRoutes(fastify, {
		translationProvider,
		draftProvider,
		lavalinkRestUrl: env.LAVALINK_REST_URL,
		lavalinkPassword: env.LAVALINK_PASSWORD,
		notifierUrl: env.NOTIFIER_URL,
		notifierAuthKey: env.notifierAuthKey,
		storageUrl: env.STORAGE_URL,
		storageAuthKey: env.storageAuthKey,
		ttsUrl: env.SIRU_TTS_URL,
		guildPurge,
		transcriptKeys,
		nowPlayingProgressStepMs: env.NOTIFIER_CARD_PROGRESS_STEP_MS
	});

	const stopScheduler = startOhaasaScheduler(env, translationProvider);

	await connectDb(env.DATABASE_URL);
	const stopTidy = startMemoryTidyScheduler(getDb(), translationProvider, {
		enabled: env.MEMORY_TIDY_ENABLED,
		at: env.MEMORY_TIDY_AT,
		batchSize: env.MEMORY_TIDY_BATCH_SIZE
	});
	const db = getDb();
	if (db) void resealPrivateData(db as unknown as UserMemoryDb & ChannelChatHistoryDb);
	const stopIsrc = startIsrcEnrichScheduler(
		db ? new IsrcEnricher(db, createIsrcProviders({ musicBrainzUserAgent: env.MUSICBRAINZ_USER_AGENT }), env.ISRC_ENRICH_BATCH) : null,
		{ enabled: env.ISRC_ENRICH_ENABLED }
	);

	const stopRetention = startDataRetentionScheduler(db, guildPurge, { at: env.DATA_RETENTION_AT });

	const close = createClose(
		{
			fastify,
			schedulers: [stopScheduler, stopRetention, stopTidy, stopIsrc],
			hubs: HUBS,
			disconnectCache: () => sharedCache.disconnect(),
			disconnectDb
		},
		env.SHUTDOWN_TIMEOUT_MS
	);

	return { fastify, close };
}

/** 암호화 도입 전 평문 행과 옛 키 행을 백그라운드에서 주 키로 다시 봉인해요. 새 쓰기는 항상 암호화돼요. */
async function resealPrivateData(db: UserMemoryDb & ChannelChatHistoryDb): Promise<void> {
	const logger = getLogger('private-data');
	try {
		const memory = await new UserMemoryStore({ dbNull: Prisma.DbNull }).resealAll(db);
		const history = await new ChannelChatHistoryStore().resealAll(db);
		if (memory.resealed || history.resealed) logger.info(`AI 기억 ${memory.resealed}행, 채널 대화 기록 ${history.resealed}행을 암호화했어요.`);
		if (memory.unreadable || history.unreadable) {
			logger.warn(
				`복호하지 못한 행이 있어요 (AI 기억 ${memory.unreadable}, 대화 기록 ${history.unreadable}). DATA_ENCRYPTION_KEY_PREVIOUS를 확인해 주세요.`
			);
		}
	} catch (error) {
		logger.error('private data reseal failed:', String(error));
	}
}
