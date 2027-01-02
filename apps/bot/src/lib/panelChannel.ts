import { ChannelType, type Guild, type TextChannel } from 'discord.js';

export function resolvePanelChannel(guild: Guild, channelId: string | null | undefined): TextChannel | null {
	if (!channelId) return null;
	const channel = guild.channels.cache.get(channelId);
	if (!channel) return null;
	if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) return null;
	return channel as TextChannel;
}

export async function deletePostedMessage(guild: Guild, channelId: string | null | undefined, messageId: string | null | undefined): Promise<void> {
	const channel = resolvePanelChannel(guild, channelId);
	if (!channel || !messageId) return;
	await channel.messages.delete(messageId).catch(() => null);
}
