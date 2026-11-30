import type { Message } from 'discord.js';
import type { GuildService } from '../../../services/guildService.ts';
import * as guildChannels from '../../../services/guildSettings/channels.ts';

export const PANEL_NOTICE_LIFETIME_MS = 10_000;

export async function deletePanelNoticeLater(guildService: GuildService, guildId: string, message: Message | null | undefined): Promise<void> {
	if (!message?.channelId) return;
	const panelChannelId = await guildChannels.getPanelChannel(guildService, guildId).catch(() => null);
	if (panelChannelId !== message.channelId) return;
	setTimeout(() => void message.delete().catch(() => null), PANEL_NOTICE_LIFETIME_MS).unref?.();
}
