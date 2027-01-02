import { container } from '@sapphire/framework';
import type { InteractionEditReplyOptions, Message } from 'discord.js';
import { giveawayDetailView, giveawayListView } from './views/giveawayManageView.ts';

const RECENT_ENDED = 5;

export interface GiveawaySurface {
	guildId: string;
	editReply(options: InteractionEditReplyOptions): Promise<Message>;
}

/** defer를 마친 상호작용의 답장에 나눔 목록을 띄워요. */
export async function showGiveawayList(surface: GiveawaySurface, feedback?: string): Promise<void> {
	const [running, ended] = await Promise.all([
		container.giveaways.listForAutocomplete(surface.guildId, ['running']),
		container.giveaways.listForAutocomplete(surface.guildId, ['ended'], RECENT_ENDED)
	]);
	await surface.editReply(giveawayListView(running, ended, feedback));
}

export async function showGiveawayDetail(surface: GiveawaySurface, giveawayId: string, feedback?: string): Promise<void> {
	const giveaway = await container.giveaways.find(surface.guildId, giveawayId);
	// 취소한 나눔은 할 수 있는 일이 없어요.
	if (!giveaway || giveaway.status === 'cancelled') return showGiveawayList(surface, feedback);
	await surface.editReply(giveawayDetailView(giveaway, feedback));
}
