import { container } from '@sapphire/framework';
import { versionInfo } from '@sirubot/utils';
import {
	MessageFlags,
	PermissionsBitField,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type ContainerBuilder,
	type StringSelectMenuInteraction
} from 'discord.js';
import { getConfig } from '../../lib/config.ts';
import { buildPingLines } from '../pingSummary.ts';
import { formatDayHourMinute } from '../utils/uptime.ts';
import { botInfoView, countChannels } from '../views/botInfo.ts';
import { serverInfoView } from '../views/server.ts';

type InfoInteraction = ChatInputCommandInteraction | ButtonInteraction | StringSelectMenuInteraction;

const INVITE_PERMISSIONS = new PermissionsBitField([
	PermissionsBitField.Flags.Connect,
	PermissionsBitField.Flags.Speak,
	PermissionsBitField.Flags.UseVAD,
	PermissionsBitField.Flags.ViewChannel,
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.EmbedLinks,
	PermissionsBitField.Flags.AttachFiles,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.AddReactions,
	PermissionsBitField.Flags.UseExternalEmojis
]);

const inviteUrl = (clientId: string) =>
	`https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=${INVITE_PERMISSIONS.bitfield}&scope=bot%20applications.commands`;

export interface OpenBotInfoOptions {
	ephemeral?: boolean;
}

const isPublicComponentMessage = (interaction: ButtonInteraction | StringSelectMenuInteraction): boolean =>
	Boolean(interaction.message.flags && !interaction.message.flags.has(MessageFlags.Ephemeral));

/** 명령이면 옵션대로 새 답장(기본 비공개), 공개 메시지의 버튼이면 새 비공개 답장, 비공개 화면의 버튼·메뉴면 보던 메시지에 띄워요. */
async function acknowledge(interaction: InfoInteraction, ephemeral: boolean): Promise<void> {
	if (interaction.isChatInputCommand()) {
		await interaction.deferReply(ephemeral ? { flags: [MessageFlags.Ephemeral] } : undefined);
		return;
	}
	if (isPublicComponentMessage(interaction)) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		return;
	}
	await interaction.deferUpdate();
}

const show = (interaction: InfoInteraction, view: ContainerBuilder) =>
	container.screenTurns.edit(interaction, { components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });

async function measureConnections(guildId: string | null, commandMs: number): Promise<string[]> {
	const { client, audio, redisStore, incidentNotice, dataApi } = container;
	const pings = client.ws.shards.map((shard) => shard.ping).filter((ping) => ping >= 0);
	const [notice, errors] = await Promise.all([incidentNotice.current().catch(() => null), dataApi.fetchRecentPlaybackErrors().catch(() => [])]);
	return buildPingLines({
		now: Date.now(),
		guildId,
		commandMs,
		gatewayMs: pings.length > 0 ? pings.reduce((sum, ping) => sum + ping, 0) / pings.length : -1,
		redisReady: redisStore.ready,
		nodes: [...(audio?.nodeManager.nodes.values() ?? [])].map((node) => ({ id: node.id, connected: node.connected, ping: node.heartBeatPing })),
		guildNodeId: guildId ? (audio?.getPlayer(guildId)?.node.id ?? null) : null,
		notice,
		errors
	});
}

/** 봇 정보, 응답 속도, 초대, 이 서버를 한 화면에 보여줘요. 응답 속도는 열 때마다 새로 재요. */
export async function openBotInfo(interaction: InfoInteraction, options: OpenBotInfoOptions = {}): Promise<void> {
	await acknowledge(interaction, options.ephemeral ?? true);
	const commandMs = Math.max(0, Date.now() - interaction.createdTimestamp);
	const { client } = container;
	const { guild } = interaction;
	await show(
		interaction,
		botInfoView({
			guilds: client.guilds.cache.size,
			uptime: formatDayHourMinute(process.uptime()),
			version: versionInfo.getVersion(),
			connection: await measureConnections(interaction.guildId, commandMs),
			server: guild
				? { members: guild.memberCount, channels: countChannels(guild.channels.cache.values()).total, createdAt: guild.createdTimestamp }
				: null,
			inviteUrl: client.user ? inviteUrl(client.user.id) : null,
			...getConfig().links
		})
	);
}

export async function openServerInfo(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
	await acknowledge(interaction, true);
	if (interaction.inCachedGuild()) await show(interaction, serverInfoView(interaction.guild));
}
