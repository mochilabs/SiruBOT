import { ButtonBuilder, ButtonStyle } from 'discord.js';
import { getConfig } from './config.ts';

export type DashboardTab = 'home' | 'role-panels' | 'ticket' | 'giveaways' | 'scheduled-messages';

/** 대시보드 주소를 정하지 않은 봇에서는 null이라, 버튼을 넣지 않아요. */
export function dashboardButton(guildId: string, tab: DashboardTab, label: string): ButtonBuilder | null {
	return linkTo(`/servers/${guildId}?tab=${tab}`, label);
}

export const webPlayerButton = (guildId: string, label: string) => linkTo(`/player/${guildId}`, label);

function linkTo(path: string, label: string): ButtonBuilder | null {
	const { dashboardUrl } = getConfig().links;
	return dashboardUrl ? new ButtonBuilder().setURL(`${dashboardUrl}${path}`).setLabel(label).setStyle(ButtonStyle.Link) : null;
}
