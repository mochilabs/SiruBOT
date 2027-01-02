import { hostname } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@sirubot/prisma';
import { PrismaPg } from '@prisma/adapter-pg';

import { SapphireClient } from '@sapphire/framework';
import { RootData, container, getRootData } from '@sapphire/pieces';
import { getConfig, shouldLogQueries } from '../lib/config.ts';

import { ClientOptions } from 'discord.js';
import { LavalinkManager, LavalinkNodeOptions } from 'lavalink-client';

import { GuildService } from '../services/guildService.ts';
import { setContextThemeResolver } from '@sirubot/utils';
import { currentGuildTheme } from '../lib/guildTheme.ts';
import { inGuildTheme } from '../lib/guildThemeScope.ts';
import {
	ChatTtsService,
	TtsPronunciationService,
	TtsService,
	TtsUserSettingsService,
	VoiceLab,
	VoiceLabClient,
	createVoicePromptWriter,
	getTtsConfig
} from '../features/tts/index.ts';
import { CountingStateStore } from '../features/counting/index.ts';
import { UsageRecorder } from '../features/usage-metrics/index.ts';
import { usageFeatureKey } from '@sirubot/utils/modules';
import { createGuildLifecycleService } from '../services/guildLifecycle.ts';
import { GuildJobScheduler } from '../services/guildJobScheduler.ts';
import { createIncidentNoticeService } from '../services/incidentNotice.ts';
import { BotActivityService } from '../services/botActivity.ts';
import { ownedChannelId } from '../lib/guildChannelChecks.ts';
import { KeyedTimers } from '../lib/keyedTimers.ts';
import { ScreenTurns } from '../lib/screenTurns.ts';
import { SessionMessages } from '../lib/sessionMessages.ts';
import { fetchCommandIndex } from '../discord/utils/commandMentions.ts';
import { AiMemoryService, ChannelHistoryStore, MemoryPromotionJobs, createAiChat, createAiTools } from '../features/ai-chat/index.ts';
import { createTicketCloseResponder, createTicketService, ticketMessages } from '../features/tickets/index.ts';
import { createCrawlerClient } from '../services/crawlerClient.ts';
import { createDataApiClient } from '../services/dataApiClient.ts';
import { WebhookRelay } from '../services/webhookRelay.ts';
import { createCustomCommandStore, createSlashRegistry } from '../features/custom-commands/index.ts';
import { dataApiAuthHeaders, gatewayBaseUrl } from '../lib/dataApi.ts';
import { EmbedFixService } from '../features/embed-fix/index.ts';
import { createAttendance, createDiceTables, createGameRecords } from '../features/games/index.ts';
import { UserProfileService } from '../features/user-data/index.ts';
import { createDebugReports } from '../features/debug-report/index.ts';
import {
	createEmojiMaker,
	createImageReader,
	createMojiClient,
	createPromptTranslator,
	getMojiConfig,
	getTranslatorLlmConfig
} from '../features/emoji-maker/index.ts';
import { createRolePanelService, rolePanelMessages, createRoleValidationResponder } from '../features/role-panels/index.ts';
import {
	AudioService,
	CustomPlayer,
	MixerService,
	NodeSessionStore,
	PlaybackReporter,
	VoiceStatusService,
	PlayerNotifier,
	PlaylistService,
	RedisStore,
	SponsorBlockService,
	VoiceServerHistory,
	TrackService,
	TrackSuggestionService,
	autoPlayRelated,
	createMusicAccess,
	createMusicControl,
	createMusicSettingsSync,
	createQueueControl,
	createFilterService,
	applyFilterState,
	createMusicPlay,
	createPlayerWebResponder,
	createPlaylistImport,
	createPlaylistImportResponder,
	isPinnedPanelChannel,
	queueRelatedUpfront,
	createVoteSkip,
	getUserQueuedTracks,
	removeStaleRelatedTracks,
	requesterIdOf,
	RELATED_TRACK_REQUESTER_ID,
	type MusicPlayServiceDeps,
	ChartPrefill,
	ChartTracks,
	createPlaylistPlayback,
	playbackMessages,
	handleMixerNeedNext,
	createMusicToolPort,
	type LavalinkDeps,
	type LavalinkLogger,
	type LavalinkShardInfo,
	PANEL_NOTICE_DELETE_KIND,
	runPanelNoticeDeleteJob,
	publishPlayerState
} from '../features/music/index.ts';
import { createJtcSetupResponder, createTempVoiceService, tempVoiceMessages } from '../features/temp-voice/index.ts';
import { BotProfileService, createBotProfileListeners } from '../features/bot-profile/index.ts';
import { createStarboardService, createStarboardDiscord } from '../features/starboard/index.ts';
import {
	createSecurityDiscord,
	createSecurityResponder,
	createSecurityService,
	createTurnstileCheck,
	createVerificationService,
	securityMessages
} from '../features/security/index.ts';
import { createScheduledMessageService, createScheduledMessageDiscord } from '../features/scheduled-messages/index.ts';
import { createGiveawayService, createGiveawayDiscord, createGiveawayManageResponder } from '../features/giveaway/index.ts';
import { createOnboardingIntentsSetListener } from '../discord/onboarding/intentsSetListener.ts';
import { createMemberGreetingService, greetingMessages, createMemberGreetingSendListener } from '../features/greeting/index.ts';
import { createBirthdayService, createBirthdayDiscord } from '../features/birthday/index.ts';
import {
	createBotAdminResponder,
	GuildMirror,
	createGuildDataResponder,
	createRedisGuildMirrorStore,
	guildChannelItems,
	guildRoleItems,
	createGuildSettingsInvalidationListener,
	createPanelPostResponder,
	createSocialWebhookResponder
} from '../features/dashboard-bridge/index.ts';
import { AppEmojiManager } from '../services/appEmojiManager.ts';
import { SapphireInterfaceLogger } from './logger.ts';
import type { AppLogger } from '../lib/appLogger.ts';
import type { CacheStore } from '../lib/cacheStore.ts';
import { RedisPublisher } from '../lib/redisPublisher.ts';
import type { RedisBinding, RedisRuntime } from '../lib/redisResponder.ts';
import { createSharedRedisSubscriber, type RedisSubscriberEntry } from './redisSubscribers.ts';
import * as guildChannels from '../services/guildSettings/channels.ts';
import * as guildChatPolicy from '../services/guildSettings/chatPolicy.ts';
import * as guildPlayback from '../services/guildSettings/playback.ts';
import * as guildJtc from '../services/guildSettings/jtc.ts';
import * as guildMixer from '../services/guildSettings/mixer.ts';
import { isMessageFeatureEnabled } from '../services/guildSettings/modules.ts';

export class BotApplication<T extends boolean> extends SapphireClient<T> {
	private rootData: RootData = getRootData();
	constructor(options: ClientOptions) {
		super({
			...options,
			// 트랙 제목 등 외부 문자열의 멘션 주입을 막기 위해 전역 기본값을 비워요.
			allowedMentions: options.allowedMentions ?? { parse: [], users: [], roles: [], repliedUser: false }
		});
	}

	public setupStore(root: string) {
		this.logger.debug(`Setting up piece root: ${root}`);
		this.stores.registerPath(join(this.rootData.root, root));
	}

	public async setupRedis(url: string) {
		const redisStore = new RedisStore(
			{
				url
			},
			{
				logger: this.logger as SapphireInterfaceLogger,
				getAudio: () => container.audio,
				attachPending: (track) => container.chartTracks.attach(track)
			}
		);
		if (!(await redisStore.connect())) {
			this.logger.warn('Redis is not reachable yet, continuing in memory-only mode while retrying in the background');
		}

		container.redisStore = redisStore;

		return redisStore;
	}

	public async setupDatabase(): Promise<PrismaClient> {
		// LOGLEVEL이 debug 이하일 때만 쿼리 파라미터 구성 비용을 감수하고 query 이벤트를 연결해요.
		const config = getConfig();
		const logQueries = shouldLogQueries(config.logLevel);
		const prismaEventLog: Array<{ level: 'error' | 'warn' | 'info' | 'query'; emit: 'event' }> = [
			{ level: 'error', emit: 'event' },
			{ level: 'warn', emit: 'event' },
			{ level: 'info', emit: 'event' }
		];
		if (logQueries) prismaEventLog.push({ level: 'query', emit: 'event' });

		const db = new PrismaClient({
			adapter: new PrismaPg({
				connectionString: config.database.url
			}),
			log: prismaEventLog
		});

		const subLogger = (this.logger as SapphireInterfaceLogger).getSubLogger({ name: 'prisma' });
		if (logQueries) db.$on('query', (e) => subLogger.debug(e.query));
		db.$on('info', (e) => subLogger.info(e.message));
		db.$on('warn', (e) => subLogger.warn(e.message));
		db.$on('error', (e) => subLogger.error(e.message));

		await db.$connect();
		container.db = db;

		return db;
	}

	public setupServices(shardInfo: { shardIds: number[]; shardCount: number } = { shardIds: [0], shardCount: 1 }) {
		container.shardInfo = shardInfo;
		container.stoppables = [];
		const appLogger: AppLogger = {
			info: (msg: string, ...values: unknown[]) => container.logger.info(msg, ...values),
			warn: (msg: string, ...values: unknown[]) => container.logger.warn(msg, ...values),
			error: (msg: string, ...values: unknown[]) => container.logger.error(msg, ...values),
			debug: (msg: string, ...values: unknown[]) => container.logger.debug(msg, ...values)
		};
		const subscriberLogger = appLogger;
		const lavalinkLogger: LavalinkLogger = {
			...appLogger,
			getSubLogger: (settings) => (container.logger as SapphireInterfaceLogger).getSubLogger(settings)
		};
		const lavalink: LavalinkDeps = {
			logger: lavalinkLogger,
			get config() {
				const cfg = getConfig();
				return {
					redisSigning: cfg.redis.signing,
					dashboardUrl: cfg.links.dashboardUrl,
					notifier: cfg.notifier,
					playback: { maxConsecutiveErrors: cfg.playback.maxConsecutiveErrors },
					mixer: { confirmTimeoutMs: cfg.mixer.confirmTimeoutMs },
					autoplay: cfg.autoplay
				};
			},
			get guildService() {
				return container.guildService;
			},
			get trackService() {
				return container.trackService;
			},
			get chartTracks() {
				return container.chartTracks;
			},
			get dataApi() {
				return container.dataApi;
			},
			get chatTtsService() {
				return container.chatTtsService;
			},
			get playbackReporter() {
				return container.playbackReporter;
			},
			get voiceStatus() {
				return container.voiceStatus;
			},
			get incidentNotice() {
				return container.incidentNotice;
			},
			get sponsorBlockService() {
				return container.sponsorBlockService;
			},
			get mixerService() {
				return container.mixerService;
			},
			get playerNotifier() {
				return container.playerNotifier;
			},
			get guildJobScheduler() {
				return container.guildJobScheduler;
			},
			get audio() {
				return container.audio;
			},
			get client() {
				return container.client;
			},
			get redisStore() {
				return container.redisStore;
			},
			get shardInfo(): LavalinkShardInfo | undefined {
				return container.shardInfo;
			},
			playerStatePublishTracker: new Map(),
			relatedFetchInFlight: new Map()
		};
		container.lavalink = lavalink;
		container.dataApi = createDataApiClient({ logger: appLogger, getConfig: () => getConfig().dataApi });
		container.crawler = createCrawlerClient({ getConfig: () => getConfig().crawler });
		container.webhookRelay = new WebhookRelay({ logger: appLogger, getBotUser: () => container.client.user });
		container.guildService = new GuildService({ db: container.db });
		setContextThemeResolver(currentGuildTheme);
		container.trackService = new TrackService({ db: container.db, logger: appLogger });
		container.trackSuggestions = new TrackSuggestionService({ db: container.db });
		container.playlistService = new PlaylistService({ db: container.db });
		const getOwnedPanelChannel = async (guildId: string) =>
			ownedChannelId(container.client.guilds.cache.get(guildId), await guildChannels.getPanelChannel(container.guildService, guildId));
		container.audioService = new AudioService({
			logger: appLogger,
			guildService: container.guildService,
			lavalink,
			getAudio: () => container.audio,
			getClient: () => container.client,
			getMixerService: () => container.mixerService,
			getPanelChannel: getOwnedPanelChannel
		});
		container.playlistImport = createPlaylistImport({
			db: container.db,
			loadPlaylist: (link) => container.audioService.loadPlaylist(link)
		});
		container.stoppables.push(container.playlistImport);
		container.mixerService = new MixerService({
			logger: appLogger,
			getMixerSettings: (guildId) => guildMixer.getMixerSettings(container.guildService, guildId),
			lavalink,
			callTimeoutMs: getConfig().mixer.callTimeoutMs,
			getPlayerNotifier: () => container.playerNotifier
		});
		container.sponsorBlockService = new SponsorBlockService({
			logger: appLogger,
			guildService: container.guildService,
			getMixerSettings: (guildId) => guildMixer.getMixerSettings(container.guildService, guildId),
			messages: playbackMessages,
			getClient: () => container.client,
			getMixerService: () => container.mixerService,
			lavalink,
			armNextTrack: (player, event) => handleMixerNeedNext(lavalink, player, event)
		});
		container.stoppables.push(container.sponsorBlockService);
		container.voiceServerHistory = new VoiceServerHistory(() => container.audio?.nodeManager.nodes.values() ?? []);
		container.voiceServerHistory.start();
		container.stoppables.push(container.voiceServerHistory);
		container.playlistPlayback = createPlaylistPlayback({
			audioService: container.audioService,
			getAudio: () => container.audio,
			logger: appLogger
		});
		container.stoppables.push(container.playlistPlayback);
		container.ttsService = new TtsService({ logger: appLogger, getTtsConfig });
		container.ttsUserSettings = new TtsUserSettingsService({ db: container.db, logger: appLogger });
		container.ttsPronunciation = new TtsPronunciationService({ db: container.db, logger: appLogger });
		const cacheStore: CacheStore = {
			isReady: () => container.redisStore.ready,
			get: (key) => container.redisStore.getCacheValue(key),
			set: (key, value, ttlSeconds) => container.redisStore.setCacheValue(key, value, ttlSeconds),
			delete: (key) => container.redisStore.deleteCacheValue(key),
			claim: (key, ttlSeconds, value = '1') => container.redisStore.setCacheValueNX(key, value, ttlSeconds),
			increment: (key, ttlSeconds) => container.redisStore.incrementCacheCounter(key, ttlSeconds),
			decrement: (key, ttlSeconds) => container.redisStore.decrementCacheCounter(key, ttlSeconds)
		};
		container.voiceLab = new VoiceLab({
			logger: appLogger,
			client: new VoiceLabClient({ getTtsConfig }),
			writer: createVoicePromptWriter({ logger: appLogger, getLlmConfig: getTranslatorLlmConfig }),
			store: cacheStore
		});
		container.stoppables.push(container.voiceLab);
		container.chartTracks = new ChartTracks({ db: container.db, logger: appLogger });
		const chartPrefill = new ChartPrefill({
			store: cacheStore,
			tracks: container.chartTracks,
			fetchChart: container.crawler.isEnabled() ? (id) => container.crawler.fetchChart(id) : null,
			getNode: () => container.audio?.nodeManager.leastUsedNodes('players')[0],
			logger: appLogger
		});
		chartPrefill.start();
		container.stoppables.push(chartPrefill);
		container.debugReports = createDebugReports({
			store: cacheStore
		});
		container.chatTtsService = new ChatTtsService({
			logger: appLogger,
			tts: container.ttsService,
			pronunciation: container.ttsPronunciation,
			mixer: container.mixerService,
			playback: container.audioService,
			settings: {
				getTtsDuck: (guildId) => guildPlayback.getTtsDuck(container.guildService, guildId),
				getTtsVolume: (guildId) => guildPlayback.getTtsVolume(container.guildService, guildId),
				getTtsAnnounceMode: (guildId) => guildPlayback.getTtsAnnounceMode(container.guildService, guildId),
				getTtsSettings: (guildId) => guildChatPolicy.getTtsSettings(container.guildService, guildId)
			},
			getPlayer: (guildId) => container.audio.getPlayer(guildId)
		});
		container.tempVoiceService = createTempVoiceService({
			logger: appLogger,
			settings: {
				getJtcSettings: (guildId) => guildJtc.getJtcSettings(container.guildService, guildId),
				setJtcCategory: (guildId, categoryId, markerChannelId) =>
					guildJtc.setJtcCategory(container.guildService, guildId, categoryId, markerChannelId)
			},
			roomStore: {
				getFields: (key) => container.redisStore.getCacheHashFields(key),
				// 30 days of inactivity is enough; live rooms refresh the TTL on every write.
				setFields: (key, fields) => container.redisStore.setCacheHashFields(key, fields, 30 * 24 * 60 * 60),
				deleteField: (key, field) => container.redisStore.deleteCacheHashField(key, field)
			},
			discord: {
				guildIds: () => [...container.client.guilds.cache.keys()],
				fetchGuild: (guildId) => container.client.guilds.fetch(guildId),
				fetchChannel: (channelId) => container.client.channels.fetch(channelId)
			},
			messages: tempVoiceMessages,
			emptyGraceMs: getConfig().tempVoice.emptyGraceMs,
			recordUsage: (guildId) => container.usageRecorder?.record(guildId, usageFeatureKey('msg', 'temp-voice')),
			isEnabled: (guildId) => isMessageFeatureEnabled(container.guildService, guildId, 'temp-voice')
		});
		container.stoppables.push(container.chatTtsService, container.tempVoiceService);
		container.voiceLeaveTimers = new KeyedTimers('빈 음성 채널 퇴장 타이머');
		container.customCommandTimers = new KeyedTimers('커스텀 명령어 지연 삭제');
		container.screenTurns = new ScreenTurns();
		container.sessionMessages = new SessionMessages();
		container.botActivity = new BotActivityService({
			activity: getConfig().discord.botActivity,
			getClient: () => container.client,
			getPlayerCount: () => container.audio?.players?.size ?? 0
		});
		container.stoppables.push(container.voiceLeaveTimers, container.customCommandTimers, container.botActivity);
		container.aiMemoryService = new AiMemoryService({ db: container.db, logger: appLogger });
		container.aiChatHistory = new ChannelHistoryStore({
			db: container.db,
			logger: appLogger,
			getContextTokenBudget: () => getConfig().aiChat.contextTokenBudget
		});
		const memoryPromotions = new MemoryPromotionJobs();
		container.stoppables.push(container.aiChatHistory, memoryPromotions);
		container.embedFixService = new EmbedFixService({
			logger: appLogger,
			baseUrl: gatewayBaseUrl,
			authHeaders: dataApiAuthHeaders
		});
		container.userProfile = new UserProfileService({
			db: container.db,
			getGameRecords: () => container.gameRecords,
			getAttendance: () => container.attendance
		});
		const svc = container.guildService;
		const aiTools = createAiTools({
			db: container.db,
			guildService: svc,
			settings: {
				getPanelChannel: (guildId) => guildChannels.getPanelChannel(svc, guildId),
				setPanelChannel: (guildId, channelId) => guildChannels.setPanelChannel(svc, guildId, channelId),
				setDefaultVoiceChannel: (guildId, channelId) => guildChannels.setDefaultVoiceChannel(svc, guildId, channelId),
				setPanelInputMode: (guildId, mode) => guildChannels.setPanelInputMode(svc, guildId, mode),
				setDJRole: (guildId, roleId) => guildPlayback.setDJRole(svc, guildId, roleId),
				getDJRole: (guildId) => guildPlayback.getDJRole(svc, guildId),
				getVolume: (guildId) => guildPlayback.getVolume(svc, guildId),
				updateVolume: (guildId, volume) => guildPlayback.updateVolume(svc, guildId, volume),
				getRepeat: (guildId) => guildPlayback.getRepeat(svc, guildId),
				setRepeat: (guildId, repeat) => guildPlayback.setRepeat(svc, guildId, repeat),
				getRelated: (guildId) => guildPlayback.getRelated(svc, guildId),
				setRelated: (guildId, related) => guildPlayback.setRelated(svc, guildId, related),
				getTtsAnnounceMode: (guildId) => guildPlayback.getTtsAnnounceMode(svc, guildId),
				setTtsAnnounceMode: (guildId, mode) => guildPlayback.setTtsAnnounceMode(svc, guildId, mode),
				updateTtsVolume: (guildId, volume) => guildPlayback.updateTtsVolume(svc, guildId, volume),
				updateTtsDuck: (guildId, duck) => guildPlayback.updateTtsDuck(svc, guildId, duck),
				getEnableController: (guildId) => guildPlayback.getEnableController(svc, guildId),
				setEnableController: (guildId, enabled) => guildPlayback.setEnableController(svc, guildId, enabled),
				setSponsorBlockSegments: (guildId, segments) => guildPlayback.setSponsorBlockSegments(svc, guildId, segments),
				getMixerSettings: (guildId) => guildMixer.getMixerSettings(svc, guildId),
				setSilenceSkip: (guildId, enabled) => guildMixer.setSilenceSkip(svc, guildId, enabled),
				setCrossfade: (guildId, enabled, durationMs) => guildMixer.setCrossfade(svc, guildId, enabled, durationMs),
				setNormalization: (guildId, enabled) => guildMixer.setNormalization(svc, guildId, enabled),
				setJtcEnabled: (guildId, enabled) => guildJtc.setJtcEnabled(svc, guildId, enabled),
				setJtcTemplate: (guildId, template) => guildJtc.setJtcTemplate(svc, guildId, template),
				setJtcUserLimit: (guildId, limit) => guildJtc.setJtcUserLimit(svc, guildId, limit),
				getAiSettings: (guildId) => guildChatPolicy.getAiSettings(svc, guildId),
				getTtsSettings: (guildId) => guildChatPolicy.getTtsSettings(svc, guildId),
				setFeatureDefaultEnabled: (guildId, feature, enabled) => guildChatPolicy.setFeatureDefaultEnabled(svc, guildId, feature, enabled),
				setChannelFeatureEnabled: (guildId, feature, channelId, enabled) =>
					guildChatPolicy.setChannelFeatureEnabled(svc, guildId, feature, channelId, enabled),
				getChatToolSettings: (guildId) => guildChatPolicy.getChatToolSettings(svc, guildId),
				setCountingEnabled: (guildId, enabled) => guildChatPolicy.setCountingEnabled(svc, guildId, enabled),
				setCountingChannel: (guildId, channelId) => guildChatPolicy.setCountingChannel(svc, guildId, channelId)
			},
			musicPort: createMusicToolPort({ lavalink }),
			aiMemory: container.aiMemoryService,
			audioService: container.audioService,
			mixerService: container.mixerService,
			sponsorBlock: container.sponsorBlockService,
			playlistService: container.playlistService,
			tempVoice: container.tempVoiceService,
			getMusic: () => container.music,
			getQueueControl: () => container.queueControl,
			getFilters: () => container.filters,
			getMusicPlay: () => container.musicPlay,
			getAudio: () => container.audio,
			getClient: () => container.client,
			getCommands: () => container.stores.get('commands'),
			fetchCommandIndex,
			getSearchConfig: () => getConfig().search,
			dataApi: container.dataApi,
			getUserProfile: (userId) => container.userProfile.getProfile(userId),
			syncTextChannelPanel: (guildId, previousChannelId) => container.playerNotifier.syncPanel(guildId, previousChannelId)
		});
		container.aiChat = createAiChat({
			logger: appLogger,
			settings: {
				getAiSettings: (guildId) => guildChatPolicy.getAiSettings(svc, guildId),
				getDJRole: (guildId) => guildPlayback.getDJRole(svc, guildId)
			},
			memory: container.aiMemoryService,
			history: container.aiChatHistory,
			promotions: memoryPromotions,
			tools: aiTools,
			getClient: () => container.client,
			getPlayer: (guildId) => container.audio?.getPlayer?.(guildId),
			getRedisStore: () => container.redisStore,
			getContextTokenBudget: () => getConfig().aiChat.contextTokenBudget
		});
		container.countingState = new CountingStateStore({ getRedisStore: () => container.redisStore });
		container.stoppables.push(container.countingState);
		container.playbackReporter = new PlaybackReporter({
			logger: appLogger,
			getClient: () => container.client,
			getDataApiConfig: () => getConfig().dataApi,
			recordUsage: (guildId, type) => container.usageRecorder?.record(guildId, usageFeatureKey('playback', type))
		});
		container.stoppables.push(container.playbackReporter);
		container.voiceStatus = new VoiceStatusService({ logger: appLogger, getClient: () => container.client });
		container.stoppables.push(container.voiceStatus);
		container.incidentNotice = createIncidentNoticeService({
			getRedisStore: () => container.redisStore,
			signing: getConfig().redis.signing,
			logger: appLogger
		});
		container.guildLifecycle = createGuildLifecycleService({ db: container.db });
		container.usageRecorder = new UsageRecorder({
			db: container.db,
			firstUse: container.guildLifecycle,
			logger: appLogger
		});
		container.stoppables.push(container.usageRecorder);
		container.guildJobScheduler = new GuildJobScheduler({
			db: container.db,
			getOwnedGuildIds: () => [...container.client.guilds.cache.keys()],
			logger: appLogger,
			processId: `${hostname()}:${process.pid}`,
			runInGuild: inGuildTheme
		});
		container.stoppables.push(container.guildJobScheduler);
		container.starboardService = createStarboardService({
			db: container.db,
			logger: appLogger,
			discord: createStarboardDiscord({ getClient: () => container.client, logger: appLogger }),
			recordUsage: (guildId) => container.usageRecorder?.record(guildId, usageFeatureKey('msg', 'starboard'))
		});
		container.stoppables.push(container.starboardService);
		const securityDiscord = createSecurityDiscord({ getClient: () => container.client, logger: appLogger });
		const recordSecurity = (guildId: string) => container.usageRecorder?.record(guildId, usageFeatureKey('msg', 'security'));
		container.turnstileState = createTurnstileCheck(() => getConfig().links.dashboardUrl);
		container.securityService = createSecurityService({
			db: container.db,
			logger: appLogger,
			discord: securityDiscord,
			messages: securityMessages,
			turnstileMissing: async () => (await container.turnstileState()) === 'missing',
			recordUsage: recordSecurity
		});
		container.verificationService = createVerificationService({
			db: container.db,
			logger: appLogger,
			getSettings: (guildId) => container.securityService.getSettings(guildId),
			getDashboardUrl: () => getConfig().links.dashboardUrl,
			turnstileState: container.turnstileState,
			renderCaptcha: container.dataApi.renderCaptcha,
			discord: securityDiscord,
			messages: securityMessages,
			recordUsage: recordSecurity
		});
		container.stoppables.push(container.securityService, container.verificationService);
		container.scheduledMessages = createScheduledMessageService({
			db: container.db,
			scheduler: container.guildJobScheduler,
			logger: appLogger,
			discord: createScheduledMessageDiscord({ getClient: () => container.client, logger: appLogger })
		});
		container.giveaways = createGiveawayService({
			db: container.db,
			scheduler: container.guildJobScheduler,
			logger: appLogger,
			discord: createGiveawayDiscord({ getClient: () => container.client, logger: appLogger })
		});
		container.stoppables.push(container.giveaways);
		container.customCommandStore = createCustomCommandStore({ db: container.db, logger: appLogger });
		container.customSlashRegistry = createSlashRegistry({
			db: container.db,
			getGuild: (guildId) => container.client.guilds.cache.get(guildId),
			getCoreCommandNames: () => container.stores.get('commands').keys()
		});
		container.emojiMaker = createEmojiMaker({
			logger: appLogger,
			client: createMojiClient({ getMojiConfig }),
			translator: createPromptTranslator({ logger: appLogger, getLlmConfig: getTranslatorLlmConfig }),
			imageReader: createImageReader({ logger: appLogger, getLlmConfig: getTranslatorLlmConfig })
		});
		container.gameRecords = createGameRecords({ db: container.db });
		container.attendance = createAttendance({ db: container.db });
		container.diceTables = createDiceTables();
		container.ticketService = createTicketService({
			db: container.db,
			logger: appLogger,
			messages: ticketMessages,
			uploadObject: container.dataApi.uploadObject,
			isArchiveConfigured: () => gatewayBaseUrl() !== null
		});
		container.rolePanelService = createRolePanelService({ db: container.db, logger: appLogger, messages: rolePanelMessages });
		container.stoppables.push(container.ticketService);

		// REDIS_AUTH_KEY ?? AUTH_KEY; 미설정 시 서명 없는 구버전 모드로 동작해요.
		const redisSigning = getConfig().redis.signing;
		const redisPublisher = new RedisPublisher({ getStore: () => container.redisStore, signing: redisSigning, logger: subscriberLogger });
		container.botProfileService = new BotProfileService({
			logger: subscriberLogger,
			signing: redisSigning,
			publisher: redisPublisher,
			getRedisStore: () => container.redisStore,
			getGuild: (guildId) => container.client.guilds.cache.get(guildId),
			getBotUsername: () => container.client.user?.username
		});
		container.memberGreetingService = createMemberGreetingService({
			logger: subscriberLogger,
			signing: redisSigning,
			publisher: redisPublisher,
			getPendingStore: () => container.redisStore,
			getGuild: (guildId) => container.client.guilds.cache.get(guildId),
			getGuildSettings: (guildId) => container.guildService.getGuild(guildId),
			renderMemberCard: container.dataApi.renderMemberCard,
			messages: greetingMessages,
			recordUsage: (guildId) => container.usageRecorder?.record(guildId, usageFeatureKey('msg', 'greeting'))
		});

		container.guildJobScheduler.register(PANEL_NOTICE_DELETE_KIND, (job) => runPanelNoticeDeleteJob(container.client, job));

		container.birthday = createBirthdayService({
			db: container.db,
			scheduler: container.guildJobScheduler,
			logger: appLogger,
			discord: createBirthdayDiscord({
				getClient: () => container.client,
				logger: appLogger,
				renderMemberCard: container.dataApi.renderMemberCard,
				messages: greetingMessages
			}),
			isFeatureEnabled: (guildId) => isMessageFeatureEnabled(container.guildService, guildId, 'birthday'),
			recordUsage: (guildId) => container.usageRecorder?.record(guildId, usageFeatureKey('msg', 'birthday'))
		});

		container.guildMirror = new GuildMirror({
			store: createRedisGuildMirrorStore(async (label, run) => (await container.redisStore?.attempt(label, run)) ?? false),
			signing: redisSigning,
			shardCount: shardInfo.shardCount,
			getGuildIds: () => container.client.guilds.cache.keys(),
			readLists: (guildId) => {
				const guild = container.client.guilds.cache.get(guildId);
				return guild?.available ? { channels: guildChannelItems(guild), roles: guildRoleItems(guild) } : null;
			},
			logger: appLogger
		});
		container.stoppables.push(container.guildMirror);

		const redisRuntime: RedisRuntime = {
			logger: subscriberLogger,
			signing: redisSigning,
			publisher: redisPublisher,
			resolveGuild: (guildId) => container.client.guilds.cache.get(guildId)
		};
		const redisBindings: RedisBinding[] = [
			createGuildSettingsInvalidationListener(),
			...createBotProfileListeners(),
			createMemberGreetingSendListener(),
			createOnboardingIntentsSetListener(),
			createPlayerWebResponder(),
			createPlaylistImportResponder(),
			createJtcSetupResponder(),
			createSecurityResponder(),
			createGuildDataResponder(),
			createSocialWebhookResponder(),
			createBotAdminResponder(),
			createPanelPostResponder(),
			createTicketCloseResponder(),
			createGiveawayManageResponder(() => container.giveaways),
			createRoleValidationResponder()
		];
		container.redisSubscribers = [
			createSharedRedisSubscriber({ name: '대시보드 연동', logger: subscriberLogger, runtime: redisRuntime, bindings: redisBindings })
		] satisfies RedisSubscriberEntry[];
		container.appEmojiManager = new AppEmojiManager({ logger: appLogger, getApplication: () => container.client.application });
		container.stoppables.push(container.appEmojiManager);
		this.setupMusicControl();
		this.setupQueueControl();
		this.setupFilters();
		this.setupVoteSkip();
		this.setupMusicPlay();
		this.setupMusicSettingsSync(appLogger);
	}

	private setupMusicSettingsSync(logger: AppLogger) {
		container.musicSettingsSync = createMusicSettingsSync({
			logger,
			getPlayer: (guildId) => container.audio?.getPlayer?.(guildId),
			getGuildSettings: (guildId) => container.guildService.getGuild(guildId),
			isPinnedPanelChannel: (guildId, textChannelId) => isPinnedPanelChannel(container.lavalink, guildId, textChannelId),
			mixer: {
				pushCrossfadeConfig: (player) => container.mixerService.pushCrossfadeConfig(player),
				preloadUpcoming: (player, opts) => container.mixerService.preloadUpcoming(player, opts)
			},
			sponsorBlock: {
				refreshSettings: (player) => container.sponsorBlockService.refreshSettings(player)
			},
			related: {
				queueUpfront: (player, currentTrack) => queueRelatedUpfront(container.lavalink, player, currentTrack),
				removeStale: (player) => removeStaleRelatedTracks(container.lavalink, player)
			},
			notifier: {
				sendController: (player) => container.playerNotifier.sendController(player),
				deleteController: (player) => container.playerNotifier.deleteController(player),
				updateController: (player) => container.playerNotifier.updateController(player)
			},
			savePlayer: (player) => container.redisStore.getPlayerSaver().set(player),
			publishPlayerState: (player, source) => publishPlayerState(container.lavalink, player, { immediate: true, source })
		});
	}

	private setupQueueControl() {
		container.queueControl = createQueueControl({
			access: createMusicAccess(this.musicAccessDeps()),
			getPlayer: (guildId) => container.audio.getPlayer(guildId),
			getUserQueuedTracks,
			removeStaleRelatedTracks: (player) => removeStaleRelatedTracks(container.lavalink, player),
			preloadUpcoming: (player) => container.mixerService.preloadUpcoming(player),
			publishState: (player, source) => publishPlayerState(container.lavalink, player, { source }),
			lock: container.audioService.queueLock,
			consumedHeadCount: (player) => container.audioService.consumedHeadCount(player)
		});
	}

	private setupMusicControl() {
		container.music = createMusicControl<CustomPlayer>({
			access: createMusicAccess(this.musicAccessDeps()),
			getPlayer: (guildId) => container.audio.getPlayer(guildId),
			settings: {
				saveVolume: async (guildId, volume) => (await guildPlayback.updateVolume(container.guildService, guildId, volume)).volume,
				saveRepeat: (guildId, mode) => guildPlayback.setRepeat(container.guildService, guildId, mode),
				getRelated: (guildId) => guildPlayback.getRelated(container.guildService, guildId),
				saveRelated: (guildId, enabled) => guildPlayback.setRelated(container.guildService, guildId, enabled)
			},
			mixer: {
				clearNext: (player) => container.mixerService.clearNext(player),
				skip: (player, position, uid) => container.mixerService.skip(player, position, uid)
			},
			playback: {
				ensurePlayback: (player) => container.audioService.ensurePlayback(player),
				stopPlayback: (player) => container.audioService.stopPlayback(player),
				removeController: (player) => container.playerNotifier.deleteController(player),
				playPrevious: (player) => container.audioService.playPrevious(player),
				onAutoplayChanged: (player, enabled) =>
					enabled
						? player.queue.current
							? queueRelatedUpfront(container.lavalink, player, player.queue.current)
							: Promise.resolve()
						: removeStaleRelatedTracks(container.lavalink, player)
			}
		});
	}

	private setupFilters() {
		container.filters = createFilterService<CustomPlayer>({
			access: createMusicAccess(this.musicAccessDeps()),
			getPlayer: (guildId) => container.audio.getPlayer(guildId),
			applyFilters: (player, state) => applyFilterState(player, state),
			applySpatial: (player, spatial) => container.mixerService.setSpatial(player, spatial),
			onApplied: (player) => {
				container.playerNotifier.updateFilterIndicator(player);
				publishPlayerState(container.lavalink, player, { immediate: true, source: 'filters' });
			},
			db: container.db
		});
	}

	private setupVoteSkip() {
		container.voteSkip = createVoteSkip({
			playback: (guildId) => {
				const player = container.audio.getPlayer(guildId);
				if (!player) return undefined;
				const current = player.queue.current;
				return {
					connected: player.connected ?? false,
					current: current ? { identifier: current.info.identifier, requesterId: requesterIdOf(current) } : null,
					queueLength: player.queue.tracks.length,
					userQueuedCount: getUserQueuedTracks(player).length
				};
			},
			getDjRoleId: (guildId) => guildPlayback.getDJRole(container.guildService, guildId),
			getBotUserId: () => container.client.user?.id,
			relatedRequesterId: RELATED_TRACK_REQUESTER_ID,
			music: { skipApproved: (guildId, options) => container.music.skipApproved(guildId, options) }
		});
	}

	private musicAccessDeps() {
		return {
			getBotVoiceChannelId: (guildId: string) =>
				this.guilds.cache.get(guildId)?.members.me?.voice.channelId ?? container.audio.getPlayer(guildId)?.voiceChannelId ?? null,
			getDjRoleId: (guildId: string) => guildPlayback.getDJRole(container.guildService, guildId),
			isFairQueueEnabled: (guildId: string) => guildPlayback.getFairQueue(container.guildService, guildId)
		};
	}

	private setupMusicPlay() {
		const deps: MusicPlayServiceDeps = {
			access: this.musicAccessDeps(),
			getOrCreatePlayer: (guildId, voiceChannelId, textChannelId, options) =>
				container.audioService.getOrCreatePlayer(guildId, voiceChannelId, textChannelId, options),
			searchWithoutPlayer: (query, platform, requester) => container.audioService.searchWithoutPlayer(query, platform, requester),
			connect: (player) => container.audioService.connectPlayer(player),
			enqueue: (player, tracks, options) => container.audioService.enqueueTrack(player, tracks, options),
			ensurePlayback: (player) => container.audioService.ensurePlayback(player)
		};
		container.musicPlay = createMusicPlay(deps);
	}

	public async setupAudio(nodes: LavalinkNodeOptions[], shardInfo: { shardIds: number[]; shardCount: number }) {
		const sessionStore = container.redisStore.getNodeSessionStore();
		const shardKey = NodeSessionStore.makeShardKey(shardInfo.shardIds);

		const nodeSessionMap = new Map<string, string>();
		for (const node of nodes) {
			if (node.id) {
				const sessionId = await sessionStore.get(node.id, shardKey);
				if (sessionId) {
					nodeSessionMap.set(node.id, sessionId);
				}
			}
		}

		const audio = new LavalinkManager({
			nodes: nodes.map((node) => ({
				...node,
				sessionId: !node.id ? undefined : nodeSessionMap.get(node.id),
				retryAmount: 9999,
				retryDelay: 5000
			})),
			sendToShard: (guildId, payload) => this.guilds.cache.get(guildId)?.shard.send(payload),
			client: {
				id: this.user!.id
			},
			autoSkip: false,
			playerOptions: {
				onDisconnect: {
					autoReconnect: true
				},
				onEmptyQueue: {
					destroyAfterMs: 10000,
					autoPlayFunction: (player, lastPlayedTrack) => autoPlayRelated(container.lavalink, player, lastPlayedTrack)
				},
				maxErrorsPerTime: {
					maxAmount: 3,
					threshold: 35000
				}
			},
			playerClass: CustomPlayer,
			queueOptions: {
				queueStore: container.redisStore.getQueueStore()
			}
		});

		container.shardInfo = shardInfo;
		container.playerNotifier = new PlayerNotifier(container.lavalink);
		container.stoppables.push(container.playerNotifier);
		container.audio = audio;

		return audio;
	}
}
