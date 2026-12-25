import type { FastifyInstance } from 'fastify';
import type { TranscriptKeys } from './storage.ts';
import { sharedCache } from '../utils/cache.ts';
import { breaker } from '../utils/breaker.ts';
import { lyricsBreaker } from '../providers/lyricsSearch.ts';
import { outboundPool } from '../utils/proxyPool.ts';
import { inflightCount } from '../utils/dedup.ts';
import { metrics } from '../utils/metrics.ts';
import type { OpenAICompatClient } from '../providers/openaiCompat.ts';
import type { OpenAICompatTranslationProvider } from '../providers/translate.ts';
import { ohaasaStatus } from '../services/ohaasaScheduler.ts';
import { playbackSnapshot } from '../services/playbackStore.ts';
import { memoryTidyStatus } from '../services/memoryTidy.ts';
import { isrcEnrichStatus } from '../services/isrcEnricher.ts';
import { playerHubStatus } from '../services/playerHub.ts';
import { guildDataHubStatus } from '../services/guildDataHub.ts';
import { registerDashboard } from './dashboard.ts';
import { registerSocialRoutes } from './social.ts';
import { registerOhaasaRoutes } from './ohaasa.ts';
import { registerEmbedFixRoutes } from './embed-fix.ts';
import { registerFlightRoutes } from './flight.ts';
import { registerCacheProviderRoutes } from './cache-providers.ts';
import { registerRenderRoutes } from './render.ts';
import { registerAiRoutes } from './ai.ts';
import { registerPlayerRoutes } from './player.ts';
import { registerPlaylistImportRoutes } from './playlist-import.ts';
import { registerGuildDataRoutes } from './guild-data.ts';
import { registerStorageProxyRoutes } from './storage.ts';
import { registerTtsRoutes } from './tts.ts';
import { registerBotAdminRoutes } from './bot-admin.ts';
import { registerGiveawayRoutes } from './giveaway.ts';
import { registerPanelRoutes } from './panel.ts';
import { registerTicketRoutes } from './ticket.ts';
import { registerIncidentNoticeRoutes } from './incident-notice.ts';
import { registerDataRetentionRoutes } from './data-retention.ts';
import type { GuildPurgeDeps } from '../services/dataRetention.ts';
import { dataRetentionStatus } from '../services/dataRetention.ts';

export interface RouteDeps {
	translationProvider: OpenAICompatTranslationProvider;
	draftProvider: OpenAICompatClient;
	lavalinkRestUrl?: string;
	lavalinkPassword?: string;
	notifierUrl?: string;
	notifierAuthKey?: string;
	storageUrl?: string;
	storageAuthKey?: string;
	ttsUrl?: string;
	guildPurge: GuildPurgeDeps;
	transcriptKeys: TranscriptKeys;
	nowPlayingProgressStepMs?: number;
}

export async function registerRoutes(fastify: FastifyInstance, deps: RouteDeps): Promise<void> {
	fastify.get('/api/health', async () => ({
		ok: true,
		service: 'data-api',
		redis: sharedCache.connected
	}));

	registerDashboard(fastify);

	fastify.get('/v1/status', async () => ({
		ok: true,
		redis: sharedCache.connected,
		cache: sharedCache.stats(),
		inflight: inflightCount(),
		routes: metrics.snapshot(),
		breakers: { ...breaker.snapshot(), ...lyricsBreaker.snapshot() },
		outbound: outboundPool().snapshot(),
		translation: {
			provider: deps.translationProvider.name,
			available: deps.translationProvider.available
		},
		ohaasa: ohaasaStatus(),
		playback: playbackSnapshot(),
		playerHub: playerHubStatus(),
		guildDataHub: guildDataHubStatus(),
		memoryTidy: memoryTidyStatus(),
		isrcEnrich: isrcEnrichStatus(),
		dataRetention: dataRetentionStatus()
	}));

	registerOhaasaRoutes(fastify, deps);
	registerEmbedFixRoutes(fastify, deps);
	registerFlightRoutes(fastify);
	registerCacheProviderRoutes(fastify, deps);
	registerRenderRoutes(fastify, { nowPlayingProgressStepMs: deps.nowPlayingProgressStepMs });
	registerAiRoutes(fastify, deps);
	registerPlayerRoutes(fastify, deps);
	registerPlaylistImportRoutes(fastify);
	registerGuildDataRoutes(fastify);
	registerStorageProxyRoutes(fastify, { storageUrl: deps.storageUrl, storageAuthKey: deps.storageAuthKey, keys: deps.transcriptKeys });
	registerDataRetentionRoutes(fastify, deps.guildPurge);
	registerTtsRoutes(fastify, { ttsUrl: deps.ttsUrl });
	registerBotAdminRoutes(fastify);
	registerIncidentNoticeRoutes(fastify);
	registerPanelRoutes(fastify);
	registerGiveawayRoutes(fastify);
	registerTicketRoutes(fastify);

	await registerSocialRoutes(fastify, deps);
}
