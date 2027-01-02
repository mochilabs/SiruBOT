import { ChannelType, type Client, type Guild, type GuildMember, PermissionFlagsBits, type GuildBasedChannel } from 'discord.js';

export type GuildChannelProblem = 'missing' | 'wrong-guild' | 'not-text' | 'no-view' | 'no-send';

const SENDABLE_TEXT_CHANNEL_TYPES = new Set<ChannelType>([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

export async function resolveGuildChannel(client: Client, channelId: string): Promise<GuildBasedChannel | null> {
	const channel = client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId).catch(() => null));
	if (!channel || channel.isDMBased()) return null;
	return channel;
}

export function ownedGuildChannel(client: Client, guildId: string, channelId: string): GuildBasedChannel | null {
	const channel = client.channels.cache.get(channelId);
	return channel && !channel.isDMBased() && channel.guildId === guildId ? channel : null;
}

export function ownedChannelId(guild: Guild | undefined, channelId: string | null): string | null {
	return channelId && guild?.channels.cache.has(channelId) ? channelId : null;
}

/** Hidden from @everyone: anything read here must not be copied to a channel everyone can see. */
export function isHiddenFromEveryone(channel: GuildBasedChannel): boolean {
	if (channel.type === ChannelType.PrivateThread) return true;
	const holder = channel.isThread() ? channel.parent : channel;
	return !holder?.permissionsFor(channel.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel);
}

export async function checkSendableGuildChannel(client: Client, guildId: string, channelId: string): Promise<GuildChannelProblem | null> {
	const channel = await resolveGuildChannel(client, channelId);
	if (!channel) return 'missing';
	if (channel.guildId !== guildId) return 'wrong-guild';
	if (!SENDABLE_TEXT_CHANNEL_TYPES.has(channel.type)) return 'not-text';
	const me = channel.guild.members.me ?? (await channel.guild.members.fetchMe().catch(() => null));
	const permissions = me ? channel.permissionsFor(me) : null;
	if (!permissions?.has(PermissionFlagsBits.ViewChannel)) return 'no-view';
	if (!permissions.has(PermissionFlagsBits.SendMessages)) return 'no-send';
	return null;
}

export async function fetchGuildMembersChunked(guild: Guild, userIds: readonly string[], chunkSize = 100): Promise<Map<string, GuildMember>> {
	const found = new Map<string, GuildMember>();
	const missing: string[] = [];
	const seen = new Set<string>();
	for (const id of userIds) {
		if (seen.has(id)) continue;
		seen.add(id);
		const cached = guild.members.cache.get(id);
		if (cached) found.set(id, cached);
		else missing.push(id);
	}
	for (let i = 0; i < missing.length; i += chunkSize) {
		const fetched = await guild.members.fetch({ user: missing.slice(i, i + chunkSize) });
		for (const [id, member] of fetched) found.set(id, member);
	}
	return found;
}
