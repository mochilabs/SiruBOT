import { container } from '@sapphire/framework';
import type { Guild } from 'discord.js';

export async function postTicketPanel(guild: Guild, channelId: string | undefined): Promise<{ messageId: string; channelId: string }> {
	return container.ticketService.postPanel(guild, channelId);
}
