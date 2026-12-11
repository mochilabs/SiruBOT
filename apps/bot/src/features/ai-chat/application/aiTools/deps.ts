import type { PrismaClient } from '@sirubot/prisma';
import type { RepeatMode } from 'lavalink-client';
import type { ApplicationCommand, Client } from 'discord.js';
import type { LavalinkManager } from 'lavalink-client';
import type { MemberPermissionPort } from '../../../../lib/discordPorts.ts';
import type {
	AudioService,
	CustomPlayer,
	MixerService,
	FilterService,
	MusicControl,
	MusicPlayService,
	MusicToolPort,
	PlaylistService,
	SponsorBlockService
} from '../../../music/index.ts';
import type { TempVoiceService } from '../../../temp-voice/index.ts';
import type { AiMemoryService } from '../aiMemoryService.ts';
import type { DataApiClient } from '../../../../services/dataApiClient.ts';
import type { GuildService } from '../../../../services/guildService.ts';
import type { TtsAnnounceMode } from '../../../../services/guildSettings/playback.ts';
import type { AiMode, ChatToolSettings, MixerSettings, TextChannelMode, TtsSettings } from '../../../../services/guildSettings/types.ts';

export interface AiToolSettingsPort {
	getDefaultTextChannel: (guildId: string) => Promise<string | null>;
	setDefaultTextChannel: (guildId: string, channelId: string | null) => Promise<unknown>;
	setDefaultVoiceChannel: (guildId: string, channelId: string | null) => Promise<unknown>;
	setTextChannelInputPlay: (guildId: string, enabled: boolean) => Promise<unknown>;
	setTextChannelMode: (guildId: string, mode: TextChannelMode) => Promise<unknown>;
	setTextChannelDeleteInput: (guildId: string, deleteInput: boolean) => Promise<unknown>;
	setDJRole: (guildId: string, roleId: string | null) => Promise<unknown>;
	hasDJRole: (guildId: string, member: MemberPermissionPort) => Promise<boolean>;
	getVolume: (guildId: string) => Promise<number>;
	updateVolume: (guildId: string, volume: number) => Promise<{ volume: number }>;
	getRepeat: (guildId: string) => Promise<RepeatMode>;
	setRepeat: (guildId: string, repeat: RepeatMode) => Promise<RepeatMode>;
	getRelated: (guildId: string) => Promise<boolean>;
	setRelated: (guildId: string, related: boolean) => Promise<boolean>;
	getTtsAnnounceMode: (guildId: string) => Promise<TtsAnnounceMode>;
	setTtsAnnounceMode: (guildId: string, mode: TtsAnnounceMode) => Promise<TtsAnnounceMode>;
	updateTtsVolume: (guildId: string, volume: number) => Promise<{ volume: number }>;
	updateTtsDuck: (guildId: string, duckLevel: number) => Promise<{ ttsDuckLevel: number }>;
	getEnableController: (guildId: string) => Promise<boolean>;
	setEnableController: (guildId: string, enabled: boolean) => Promise<unknown>;
	setSponsorBlockSegments: (guildId: string, segments: string[]) => Promise<string[]>;
	getMixerSettings: (guildId: string) => Promise<MixerSettings>;
	setSilenceSkip: (guildId: string, enabled: boolean) => Promise<unknown>;
	setCrossfade: (guildId: string, enabled: boolean, durationMs?: number) => Promise<{ crossfadeEnabled: boolean; crossfadeMs: number }>;
	setNormalization: (guildId: string, enabled: boolean) => Promise<unknown>;
	setJtcEnabled: (guildId: string, enabled: boolean) => Promise<unknown>;
	setJtcTemplate: (guildId: string, template: string) => Promise<unknown>;
	setJtcUserLimit: (guildId: string, userLimit: number) => Promise<unknown>;
	getAiSettings: (guildId: string) => Promise<{ mode: AiMode; channelIds: string[] }>;
	setAiMode: (guildId: string, mode: AiMode) => Promise<AiMode>;
	setChannelAiEnabled: (
		guildId: string,
		channelId: string,
		enabled: boolean,
		allTextChannelIds: string[]
	) => Promise<{ mode: AiMode; channelIds: string[] }>;
	getTtsSettings: (guildId: string) => Promise<TtsSettings>;
	setChannelTtsEnabled: (guildId: string, channelId: string, enabled: boolean, allTextChannelIds: string[]) => Promise<TtsSettings>;
	getChatToolSettings: (guildId: string) => Promise<ChatToolSettings>;
	setCountingEnabled: (guildId: string, enabled: boolean) => Promise<boolean>;
	setCountingChannel: (guildId: string, channelId: string | null) => Promise<unknown>;
}

export interface AiToolCommandInfo {
	name: string;
	description: string;
	fullCategory: readonly string[];
	options: { preconditions?: unknown };
}

export interface AiToolSearchConfig {
	searxngEnabled: boolean;
	searxngBaseUrl: string | undefined;
}

/** music·audio·client·명령어 스토어는 setupServices 이후 채워져 호출 시점에 읽어요. */
export interface AiToolDeps {
	db: PrismaClient;
	guildService: GuildService;
	settings: AiToolSettingsPort;
	aiMemory: AiMemoryService;
	audioService: AudioService;
	mixerService: MixerService;
	sponsorBlock: Pick<SponsorBlockService, 'refreshSettings'>;
	musicPort: MusicToolPort;
	playlistService: PlaylistService;
	tempVoice: Pick<TempVoiceService, 'setupMarkerChannel'>;
	getMusic: () => MusicControl;
	getFilters: () => FilterService;
	getMusicPlay: () => MusicPlayService;
	getAudio: () => LavalinkManager<CustomPlayer> | undefined;
	getClient: () => Client;
	getCommands: () => Iterable<[string, AiToolCommandInfo]>;
	fetchCommandIndex: (guildId: string | null) => Promise<ReadonlyMap<string, ApplicationCommand>>;
	getSearchConfig: () => AiToolSearchConfig;
	dataApi: Pick<DataApiClient, 'fetchOhaasaKo' | 'fetchWeather' | 'trackDelivery' | 'searchLyrics'>;
	getUserProfile: (userId: string) => Promise<{ birthMonth: number | null; birthDay: number | null } | null>;
	syncTextChannelPanel?: (guildId: string, previousChannelId: string | null) => Promise<void>;
}
