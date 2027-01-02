import type { RolePanel, RolePanelButton } from '@sirubot/prisma';
import { emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	StringSelectMenuBuilder,
	type ContainerBuilder,
	type OverflowMenuBuilder
} from 'discord.js';
import { overflowMenu } from '../../../../lib/overflowMenu.ts';
import { dashboardButton } from '../../../../lib/dashboardLink.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { SETTINGS_BACK_ID } from '../../../music/index.ts';
import { rolePanelManageId } from '../customIds.ts';

const SELECT_MAX = 25;

export type ManagedPanel = RolePanel & { buttons: RolePanelButton[] };

const lines = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join('\n');
const buttons = (...items: Array<ButtonBuilder | OverflowMenuBuilder | null>) =>
	new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(items.filter((item) => item !== null));
const location = (panel: ManagedPanel) => (panel.channelId ? `<#${panel.channelId}>에 올림` : '아직 안 올림');

export function rolePanelListView(guildId: string, panels: ManagedPanel[], feedback?: string): ContainerBuilder {
	const view = notice(
		lines(
			feedback,
			`### ${emoji('mask')} 역할 패널 (${panels.length})`,
			...panels.map((panel) => `- **${panel.name}**, 역할 ${panel.buttons.length}개, ${location(panel)}`),
			panels.length === 0 ? '아직 역할 패널이 없어요. 대시보드에서 만들어 주세요.' : null
		)
	);
	if (panels.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(rolePanelManageId.encode('select'))
					.setPlaceholder('관리할 역할 패널을 골라요')
					.addOptions(
						panels.slice(0, SELECT_MAX).map((panel) => ({
							label: truncateText(panel.name, 100),
							description: `역할 ${panel.buttons.length}개, ${panel.channelId ? '올림' : '아직 안 올림'}`,
							value: panel.id
						}))
					)
			)
		);
	}
	return view.addActionRowComponents(
		buttons(
			dashboardButton(guildId, 'role-panels', '대시보드에서 만들기'),
			new ButtonBuilder().setCustomId(SETTINGS_BACK_ID).setLabel('설정으로').setStyle(ButtonStyle.Secondary)
		)
	);
}

export interface RolePanelDetailProps {
	panel: ManagedPanel;
	/** [올리기]를 눌렀을 때 올릴 채널이에요. */
	targetChannelId: string;
	currentChannelId: string;
	feedback?: string;
}

export function rolePanelDetailView({ panel, targetChannelId, currentChannelId, feedback }: RolePanelDetailProps): ContainerBuilder {
	const channelSelect = new ChannelSelectMenuBuilder()
		.setCustomId(rolePanelManageId.encode('channel', { panelId: panel.id }))
		.setPlaceholder('올릴 채널을 골라요')
		.setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);
	if (targetChannelId !== currentChannelId) channelSelect.setDefaultChannels(targetChannelId);
	return notice(
		lines(
			feedback,
			`### ${emoji('mask')} ${panel.name}`,
			`역할 ${panel.buttons.length}개, ${location(panel)}, 지금까지 ${panel.clickCount}번 눌림`
		)
	)
		.addActionRowComponents(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(channelSelect))
		.addActionRowComponents(
			buttons(
				new ButtonBuilder()
					.setCustomId(rolePanelManageId.encode('post', { panelId: panel.id, channelId: targetChannelId }))
					.setLabel('올리기')
					.setEmoji(emoji('pin'))
					.setStyle(ButtonStyle.Primary),
				new ButtonBuilder().setCustomId(rolePanelManageId.encode('list')).setLabel('목록으로').setStyle(ButtonStyle.Secondary),
				overflowMenu({
					items: [
						{
							label: '지우기',
							icon: emoji('trash'),
							danger: true,
							to: { customId: rolePanelManageId.encode('delete', { panelId: panel.id }) }
						}
					]
				})
			)
		);
}
