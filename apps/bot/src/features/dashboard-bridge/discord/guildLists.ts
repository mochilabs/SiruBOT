import type { GuildChannelItem, GuildRoleItem } from '@sirubot/utils';
import type { Guild } from 'discord.js';

export function guildChannelItems(guild: Guild): GuildChannelItem[] {
	// The cache also holds threads (up to 1000 active ones per guild), which can push the list past the response
	// schema's limit; data-api then drops the reply and the dashboard sees a timeout.
	return [...guild.channels.cache.values()]
		.filter((channel) => !channel.isThread())
		.map((channel) => ({
			id: channel.id,
			name: channel.name,
			type: channel.type,
			parentId: channel.parentId,
			position: 'position' in channel ? channel.position : 0
		}));
}

export function guildRoleItems(guild: Guild): GuildRoleItem[] {
	return [...guild.roles.cache.values()].map((role) => ({
		id: role.id,
		name: role.name,
		color: role.color,
		position: role.position,
		managed: role.managed
	}));
}
