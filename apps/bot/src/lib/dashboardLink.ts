import { ButtonBuilder, ButtonStyle } from 'discord.js';
import { getConfig } from './config.ts';

export type DashboardTab = 'home' | 'role-panels' | 'ticket' | 'giveaways' | 'security' | 'scheduled-messages';

/** 대시보드 주소를 정하지 않은 봇에서는 null이라, 버튼을 넣지 않아요. */
export function dashboardButton(guildId: string, tab: DashboardTab, label: string): ButtonBuilder | null {
	const { dashboardUrl } = getConfig().links;
	return dashboardUrl
		? new ButtonBuilder().setURL(`${dashboardUrl}/servers/${guildId}?tab=${tab}`).setLabel(label).setStyle(ButtonStyle.Link)
		: null;
}

/** 음성 서버와 샤드의 상태를 보는 화면이에요. */
export function serverStatusButton(label: string): ButtonBuilder | null {
	const { dashboardUrl } = getConfig().links;
	return dashboardUrl ? new ButtonBuilder().setURL(`${dashboardUrl}/shards`).setLabel(label).setStyle(ButtonStyle.Link) : null;
}

export function webPlayerUrl(guildId: string): string | null {
	const { dashboardUrl } = getConfig().links;
	return dashboardUrl ? `${dashboardUrl}/player/${guildId}` : null;
}
