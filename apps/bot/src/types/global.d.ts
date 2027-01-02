import { LavalinkManager } from 'lavalink-client';
import type {
	AudioService,
	CustomPlayer,
	LavalinkHandler,
	MixerService,
	LavalinkDeps,
	MusicControl,
	MusicSettingsSyncService,
	QueueControlService,
	PlaybackReporter,
	VoiceStatusService,
	PlayerNotifier,
	PlaylistPlayback,
	PlaylistService,
	RedisStore,
	SponsorBlockService,
	TrackService,
	TrackSuggestionService,
	VoiceServerHistory,
	VoteSkipService
} from '../features/music/index.ts';

import { PrismaClient } from '@sirubot/prisma';
import { GuildService } from '../services/guildService.ts';

declare module '@sapphire/pieces' {
	interface Container {
		audio: LavalinkManager<CustomPlayer>;
		lavalinkHandler: LavalinkHandler;
		db: PrismaClient;
		redisStore: RedisStore;
		playerNotifier: PlayerNotifier;
		lavalink: LavalinkDeps;
		music: MusicControl;
		queueControl: QueueControlService;
		filters: import('../features/music/index.ts').FilterService;
		musicPlay: import('../features/music/index.ts').MusicPlayService;
		musicSettingsSync: MusicSettingsSyncService;
		guildService: GuildService;
		trackService: TrackService;
		trackSuggestions: TrackSuggestionService;
		playlistService: PlaylistService;
		playlistImport: import('../features/music/index.ts').PlaylistImportService;
		audioService: AudioService;
		mixerService: MixerService;
		sponsorBlockService: SponsorBlockService;
		voiceServerHistory: VoiceServerHistory;
		playlistPlayback: PlaylistPlayback;
		chartTracks: import('../features/music/index.ts').ChartTrackResolver;
		voteSkip: VoteSkipService;
		ttsService: import('../features/tts/index.ts').TtsService;
		ttsUserSettings: import('../features/tts/index.ts').TtsUserSettingsService;
		ttsPronunciation: import('../features/tts/index.ts').TtsPronunciationService;
		voiceLab: import('../features/tts/index.ts').VoiceLab;
		chatTtsService: import('../features/tts/index.ts').ChatTtsService;
		tempVoiceService: import('../features/temp-voice/index.ts').TempVoiceService;
		aiChatHistory: import('../features/ai-chat/index.ts').ChannelHistoryStore;
		countingState: import('../features/counting/index.ts').CountingStateStore;
		scheduledMessages: import('../features/scheduled-messages/index.ts').ScheduledMessageService;
		birthday: import('../features/birthday/index.ts').BirthdayService;
		giveaways: import('../features/giveaway/index.ts').GiveawayService;
		starboardService: import('../features/starboard/index.ts').StarboardService;
		securityService: import('../features/security/index.ts').SecurityService;
		verificationService: import('../features/security/index.ts').VerificationService;
		turnstileState: () => Promise<import('../features/security/index.ts').TurnstileState>;
		playbackReporter: PlaybackReporter;
		voiceStatus: VoiceStatusService;
		incidentNotice: import('../services/incidentNotice.ts').IncidentNoticeService;
		guildLifecycle: import('../services/guildLifecycle.ts').GuildLifecycleService;
		guildMirror: import('../features/dashboard-bridge/index.ts').GuildMirror;
		usageRecorder: import('../features/usage-metrics/index.ts').UsageRecorder;
		guildJobScheduler: import('../services/guildJobScheduler.ts').GuildJobScheduler;
		voiceLeaveTimers: import('../lib/keyedTimers.ts').KeyedTimers;
		customCommandTimers: import('../lib/keyedTimers.ts').KeyedTimers;
		screenTurns: import('../lib/screenTurns.ts').ScreenTurns;
		sessionMessages: import('../lib/sessionMessages.ts').SessionMessages;
		botActivity: import('../services/botActivity.ts').BotActivityService;
		aiChat: import('../features/ai-chat/index.ts').AiChat;
		aiMemoryService: import('../features/ai-chat/index.ts').AiMemoryService;
		customCommandStore: import('../features/custom-commands/index.ts').CustomCommandStore;
		customSlashRegistry: import('../features/custom-commands/index.ts').SlashRegistry;
		gameRecords: import('../features/games/index.ts').GameRecords;
		attendance: import('../features/games/index.ts').Attendance;
		diceTables: import('../features/games/index.ts').DiceTables;
		debugReports: import('../features/debug-report/index.ts').DebugReports;
		userProfile: import('../features/user-data/index.ts').UserProfileService;
		embedFixService: import('../features/embed-fix/index.ts').EmbedFixService;
		emojiMaker: import('../features/emoji-maker/index.ts').EmojiMaker;
		ticketService: import('../features/tickets/index.ts').TicketService;
		rolePanelService: import('../features/role-panels/index.ts').RolePanelService;
		dataApi: import('../services/dataApiClient.ts').DataApiClient;
		crawler: import('../services/crawlerClient.ts').CrawlerClient;
		webhookRelay: import('../services/webhookRelay.ts').WebhookRelay;
		botProfileService: import('../features/bot-profile/index.ts').BotProfileService;
		memberGreetingService: import('../features/greeting/index.ts').MemberGreetingService;
		appEmojiManager?: import('../services/appEmojiManager.ts').AppEmojiManager;
		stoppables: import('../lib/lifecycle.ts').Stoppable[];
		redisSubscribers?: import('../core/redisSubscribers.ts').RedisSubscriberEntry[];
		shardClient?: import('@sirubot/shardclient').ShardClient;
		shardInfo: { shardIds: number[]; shardCount: number };
	}
}

declare module '@sapphire/framework' {
	interface Preconditions {
		ManageGuild: never;
		ModuleEnabled: never;
		CommandChannelAllowed: never;
		OwnerOnly: never;

		DJOrAlone: never;
		MemberListenable: never;
		NodeAvailable: never;
		SameVoiceChannel: never;
		SongPlaying: never;
		VoiceConnected: never;
	}
}
