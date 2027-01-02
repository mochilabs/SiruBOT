import { container } from '@sapphire/framework';
import { versionInfo } from '@sirubot/utils';
import { ChannelType, PermissionFlagsBits, type ChatInputCommandInteraction, type PermissionsBitField } from 'discord.js';
import { formatDayHourMinute } from '../../../lib/uptime.ts';
import { isRelatedTrack } from '../../music/index.ts';
import { isLabVoiceId } from '../../tts/index.ts';
import { buildDebugReport, type DebugReport, type DebugSection } from '../application/debugReport.ts';
import {
	communitySection,
	connectionSection,
	FEATURE_SETTINGS_SELECT,
	musicSettingsSection,
	playbackSection,
	securitySection,
	serverSettingsSection,
	ticketSection,
	ttsSettingsSection,
	type DebugConnections
} from '../application/debugSections.ts';
import { settingsChannelId } from '../../../lib/settingsChannel.ts';

type GuildInteraction = ChatInputCommandInteraction<'cached'>;

const TEXT_PERMISSIONS = {
	'채널 보기': PermissionFlagsBits.ViewChannel,
	'메시지 보내기': PermissionFlagsBits.SendMessages,
	'링크 첨부': PermissionFlagsBits.EmbedLinks,
	'파일 첨부': PermissionFlagsBits.AttachFiles,
	'메시지 기록 보기': PermissionFlagsBits.ReadMessageHistory,
	'반응 추가': PermissionFlagsBits.AddReactions,
	'외부 이모지 사용': PermissionFlagsBits.UseExternalEmojis,
	'메시지 관리': PermissionFlagsBits.ManageMessages
};
const VOICE_PERMISSIONS = {
	'채널 보기': PermissionFlagsBits.ViewChannel,
	연결: PermissionFlagsBits.Connect,
	말하기: PermissionFlagsBits.Speak
};

const missingPermissions = (granted: Readonly<PermissionsBitField> | null | undefined, wanted: Record<string, bigint>) =>
	Object.entries(wanted)
		.filter(([, permission]) => !granted?.has(permission))
		.map(([label]) => label)
		.join(', ') || null;

async function recentErrors(guildId: string | null): Promise<DebugConnections['errors']> {
	if (!guildId) return [];
	const errors = await container.dataApi.fetchGuildPlaybackErrors(guildId).catch(() => null);
	return (
		errors?.map(({ type, nodeId, count, at }) => ({ type, nodeId, count, minutesAgo: Math.max(0, Math.floor((Date.now() - at) / 60_000)) })) ??
		null
	);
}

async function collectConnections({ guild, guildId }: ChatInputCommandInteraction): Promise<DebugSection> {
	const { client, audio, redisStore } = container;
	return connectionSection({
		version: `${versionInfo.getVersion()} (${versionInfo.getGitHash()})`,
		shard: `${guild?.shardId ?? 0} / ${client.options.shardCount ?? 1}`,
		uptime: formatDayHourMinute(process.uptime()),
		gatewayMs: guild?.shard.ping ?? client.ws.ping,
		redisReady: redisStore.ready,
		nodes: [...(audio?.nodeManager.nodes.values() ?? [])].map((node) => ({
			id: node.id,
			connected: node.connected,
			pingMs: node.heartBeatPing,
			playing: node.stats?.playingPlayers ?? null
		})),
		errors: await recentErrors(guildId)
	});
}

function collectPlayback(guildId: string): DebugSection {
	const player = container.audio?.getPlayer(guildId);
	if (!player) return playbackSection(undefined);
	return {
		...playbackSection(player),
		'추천으로 나온 곡': isRelatedTrack(player.queue.current),
		'믹서 연결': container.mixerService.hasMixerFilter(player),
		'두 곡 겹치는 중': container.mixerService.isOverlapActive(guildId)
	};
}

async function collectChannelAccess(interaction: GuildInteraction): Promise<DebugSection> {
	const { guild, member, channel } = interaction;
	const { me } = guild.members;
	const botVoice = me?.voice.channel ?? null;
	const { djRoleId } = await container.guildService.getGuild(guild.id);
	return {
		'서버 ID': guild.id,
		'채널 ID': interaction.channelId,
		'채널 종류': channel ? ChannelType[channel.type] : null,
		'시루에게 없는 권한': missingPermissions(interaction.appPermissions, TEXT_PERMISSIONS),
		'시루가 있는 음성 채널': botVoice?.id ?? null,
		'음성 채널에서 없는 권한': botVoice && me ? missingPermissions(botVoice.permissionsFor(me), VOICE_PERMISSIONS) : null,
		'코드를 만든 사람의 음성 채널': member.voice.channelId ? (member.voice.channelId === botVoice?.id ? '시루와 같은 채널' : '다른 채널') : null,
		'소리를 껐는지': member.voice.deaf ?? false,
		'서버 관리 권한': member.permissions.has(PermissionFlagsBits.ManageGuild),
		'DJ 역할': djRoleId ? member.roles.cache.has(djRoleId) : '정하지 않음'
	};
}

async function collectTtsSettings(interaction: GuildInteraction): Promise<DebugSection> {
	const { guildId, user } = interaction;
	const [guild, preset] = await Promise.all([container.guildService.getGuild(guildId), container.ttsUserSettings.get(guildId, user.id)]);
	return {
		...ttsSettingsSection(guild, settingsChannelId(interaction.channel, interaction.channelId)),
		'내 채팅 읽어주기': preset.enabled,
		'내 목소리': preset.voice && isLabVoiceId(preset.voice) ? '직접 만든 목소리' : (preset.voice ?? '기본'),
		'내 목소리 위치': preset.channel
	};
}

const loadFeatureSettings = (guildId: string) => container.db.guild.findUniqueOrThrow({ where: { id: guildId }, select: FEATURE_SETTINGS_SELECT });

/** 사용자 ID와 대화 내용은 담지 않아요. */
export function collectDebugReport(interaction: ChatInputCommandInteraction): Promise<DebugReport> {
	if (!interaction.inCachedGuild()) return buildDebugReport({ 연결: () => collectConnections(interaction) });
	const { guildId } = interaction;
	const settings = () => container.guildService.getGuild(guildId);
	// 행이 없는 서버는 getGuild가 만들어 줘요.
	const features = settings().then(() => loadFeatureSettings(guildId));
	// 기다리는 부분이 붙기 전에 실패해도 프로세스가 죽지 않게 해요. 이유는 각 부분에 적혀요.
	features.catch(() => undefined);
	return buildDebugReport({
		재생: () => collectPlayback(guildId),
		'채널과 권한': () => collectChannelAccess(interaction),
		연결: () => collectConnections(interaction),
		'음악 설정': async () => musicSettingsSection(await settings()),
		'읽어주기 설정': () => collectTtsSettings(interaction),
		'서버 설정': async () => serverSettingsSection(await settings(), settingsChannelId(interaction.channel, interaction.channelId)),
		보안: async () => securitySection((await features).securitySettings),
		티켓: async () => ticketSection((await features).ticketConfig),
		커뮤니티: async () => communitySection(await features)
	});
}
