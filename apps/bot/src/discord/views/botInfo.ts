import { BOT_NAME, createContainer, emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	SectionBuilder,
	TextDisplayBuilder,
	time,
	TimestampStyles,
	type ContainerBuilder
} from 'discord.js';
import { commandCode } from '../../lib/commandMention.ts';
import { supportButton } from '../../lib/errorView.ts';
import { helpId } from '../customIds.ts';
import { helpHomeButton } from './help.ts';

export interface BotInfo {
	guilds: number;
	uptime: string;
	version: string;
	connection: readonly string[];
	server: { members: number; channels: number; createdAt: number } | null;
	inviteUrl: string | null;
	dashboardUrl: string | null;
	supportServerUrl: string | null;
}

const TEXT_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia]);
const VOICE_TYPES = new Set([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);

/** 스레드와 카테고리는 채널 수에 넣지 않아요. */
export function countChannels(channels: Iterable<{ type: ChannelType }>) {
	const types = [...channels].map(({ type }) => type);
	const text = types.filter((type) => TEXT_TYPES.has(type)).length;
	const voice = types.filter((type) => VOICE_TYPES.has(type)).length;
	return { text, voice, total: text + voice };
}

const linkButton = (url: string, label: string, icon: 'link' | 'chart') =>
	new ButtonBuilder().setURL(url).setLabel(label).setEmoji(emoji(icon)).setStyle(ButtonStyle.Link);

const statusPageButton = (dashboardUrl: string) => linkButton(`${dashboardUrl}/shards`, '상태 페이지', 'chart');

export function pingView(ping: number, dashboardUrl: string | null): ContainerBuilder {
	const text = new TextDisplayBuilder().setContent(ping >= 0 ? `핑 ${Math.round(ping)}ms` : '아직 핑을 재고 있어요. 잠시 뒤에 다시 써 주세요.');
	const view = createContainer();
	return dashboardUrl
		? view.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text).setButtonAccessory(statusPageButton(dashboardUrl)))
		: view.addTextDisplayComponents(text);
}

export function botInfoView(info: BotInfo): ContainerBuilder {
	const lines = [
		`### ${emoji('robot')} ${BOT_NAME}`,
		'재생, 자동 추천, 믹서, 가사를 지원하는 Discord 음악 봇이에요.',
		`서버 ${info.guilds.toLocaleString()}개, 업타임 ${info.uptime}, 버전 ${info.version}`,
		...info.connection,
		`-# 버그를 찾았다면 ${commandCode('debug', '으로/로')} 만든 코드를 함께 알려 주세요.`
	];
	if (info.server) {
		const { members, channels, createdAt } = info.server;
		lines.push(
			'',
			`**${emoji('house')} 이 서버**`,
			`멤버 ${members.toLocaleString()}명, 채널 ${channels.toLocaleString()}개, 만든 날 ${time(new Date(createdAt), TimestampStyles.LongDate)}`
		);
	}

	const buttons: ButtonBuilder[] = [];
	if (info.inviteUrl) buttons.push(linkButton(info.inviteUrl, '초대하기', 'link'));
	if (info.supportServerUrl) buttons.push(supportButton(info.supportServerUrl));
	if (info.dashboardUrl) buttons.push(statusPageButton(info.dashboardUrl));
	if (info.server) {
		buttons.push(new ButtonBuilder().setCustomId(helpId.encode('server')).setLabel('서버 자세히').setStyle(ButtonStyle.Secondary));
	}
	buttons.push(helpHomeButton());
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(lines.join('\n')))
		.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
}
