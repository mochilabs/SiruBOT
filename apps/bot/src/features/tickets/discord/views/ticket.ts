import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	ContainerBuilder,
	MessageFlags,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	UserSelectMenuBuilder
} from 'discord.js';
import { addSeparator, createContainer, emoji } from '@sirubot/utils';
import type { TicketConfig } from '@sirubot/utils/ticket';
import { dashboardButton } from '../../../../lib/dashboardLink.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { SETTINGS_BACK_ID } from '../../../music/index.ts';
import { ticketId, ticketSettingsId } from '../customIds.ts';
import type { Ticket } from '@sirubot/prisma';

export function ticketPanelView(config: TicketConfig): { flags: number; components: [ContainerBuilder] } {
	const container = createContainer().addTextDisplayComponents(
		new TextDisplayBuilder().setContent(`### ${emoji('inbox_tray')} ${config.panelTitle}`)
	);
	addSeparator(container);
	container.addTextDisplayComponents(new TextDisplayBuilder().setContent(config.panelDescription));

	const openButton = new ButtonBuilder()
		.setCustomId(ticketId.encode('open'))
		.setLabel('티켓 열기')
		.setEmoji(emoji('inbox_tray'))
		.setStyle(ButtonStyle.Primary);

	container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(openButton));

	return {
		flags: MessageFlags.IsComponentsV2,
		components: [container]
	};
}

export function ticketWelcomeView(ticket: Ticket, options: { archives: boolean }): { flags: number; components: [ContainerBuilder] } {
	const closing = options.archives
		? '티켓을 닫으면 대화를 저장하고 이 채널을 지워요. 저장한 대화는 서버 관리자가 볼 수 있어요.'
		: '티켓을 닫으면 이 채널과 대화를 지워요.';
	const lines = [
		`### ${emoji('inbox_tray')} 티켓 #${String(ticket.ticketNumber).padStart(4, '0')}`,
		`- **신청자**: <@${ticket.ownerId}>`,
		`- **담당자**: ${ticket.claimedById ? `<@${ticket.claimedById}>` : '아직 없음'}`,
		'문의 내용을 남기면 스태프가 확인하고 답변해요.',
		`-# ${closing}`
	];
	const buttons = [
		new ButtonBuilder()
			.setCustomId(ticketId.encode('claim'))
			.setLabel(ticket.claimedById ? '담당 취소' : '담당하기')
			.setEmoji(emoji('user'))
			.setStyle(ticket.claimedById ? ButtonStyle.Secondary : ButtonStyle.Primary),
		new ButtonBuilder()
			.setCustomId(ticketId.encode('members'))
			.setLabel('사람 추가·제외')
			.setEmoji(emoji('people'))
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder().setCustomId(ticketId.encode('close')).setLabel('티켓 닫기').setStyle(ButtonStyle.Danger)
	];
	const container = createContainer()
		.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')))
		.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
	return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

export interface TicketMembersProps {
	ownerId: string;
	claimedById: string | null;
	/** 신청자를 뺀, 따로 추가한 사람들이에요. */
	invited: Array<{ id: string; name: string }>;
	feedback?: string;
}

export function ticketMembersView({ ownerId, claimedById, invited, feedback }: TicketMembersProps): ContainerBuilder {
	const people = [`<@${ownerId}> (신청자)`, ...invited.map(({ id }) => `<@${id}>${id === claimedById ? ' (담당자)' : ''}`)];
	const lines = [
		feedback,
		`### ${emoji('people')} 이 티켓을 볼 수 있는 사람`,
		people.join(', '),
		'-# 스태프는 따로 추가하지 않아도 볼 수 있어요. 신청자와 시루는 뺄 수 없어요.'
	];
	const view = notice(lines.filter(Boolean).join('\n')).addActionRowComponents(
		new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
			new UserSelectMenuBuilder().setCustomId(ticketId.encode('addMember')).setPlaceholder('추가할 사람을 골라요')
		)
	);
	if (invited.length === 0) return view;
	return view.addActionRowComponents(
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(ticketId.encode('removeMember'))
				.setPlaceholder('뺄 사람을 골라요')
				.addOptions(invited.slice(0, 25).map(({ id, name }) => ({ label: truncateText(name, 100), value: id })))
		)
	);
}

export interface TicketSettingsProps {
	guildId: string;
	enabled: boolean;
	postedChannelId: string | null;
	targetChannelId: string;
	isTicketChannel: boolean;
	feedback?: string;
}

export function ticketSettingsView(props: TicketSettingsProps): ContainerBuilder {
	const { guildId, enabled, postedChannelId, targetChannelId, isTicketChannel, feedback } = props;
	const lines = [
		feedback,
		`### ${emoji('inbox_tray')} 티켓`,
		enabled
			? '문의용 패널을 채널에 올려요. 담당 역할과 분류는 대시보드에서 정해요.'
			: '지금은 티켓 기능이 꺼져 있어요. 대시보드에서 먼저 켜 주세요.',
		enabled ? `지금 패널: ${postedChannelId ? `<#${postedChannelId}>` : '아직 안 올림'} · 올릴 채널: <#${targetChannelId}>` : null
	];
	const view = notice(lines.filter(Boolean).join('\n'));
	const buttons: Array<ButtonBuilder | null> = [];
	if (enabled) {
		view.addActionRowComponents(
			new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
				new ChannelSelectMenuBuilder()
					.setCustomId(ticketSettingsId.encode('channel'))
					.setPlaceholder('패널을 올릴 채널을 골라요')
					.setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
			)
		);
		buttons.push(
			new ButtonBuilder()
				.setCustomId(ticketSettingsId.encode('post', { channelId: targetChannelId }))
				.setLabel('패널 올리기')
				.setStyle(ButtonStyle.Primary)
		);
	}
	if (isTicketChannel) {
		buttons.push(
			new ButtonBuilder().setCustomId(ticketSettingsId.encode('menu')).setLabel('티켓 메뉴 다시 올리기').setStyle(ButtonStyle.Secondary)
		);
	}
	buttons.push(
		dashboardButton(guildId, 'ticket', '대시보드에서 바꾸기'),
		new ButtonBuilder().setCustomId(SETTINGS_BACK_ID).setLabel('설정으로').setStyle(ButtonStyle.Secondary)
	);
	return view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.filter((button) => button !== null)));
}

export function ticketMessageView(message: string): { flags: number; components: [ContainerBuilder] } {
	const container = createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(message));
	return {
		flags: MessageFlags.IsComponentsV2,
		components: [container]
	};
}
