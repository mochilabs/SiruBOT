import { guildDataRpc } from '@sirubot/utils';
import type { GuildMemberItem } from '@sirubot/utils';
import type { GuildMember } from 'discord.js';
import { createRedisResponder, type RedisBinding } from '../../../lib/redisResponder.ts';
import { guildChannelItems, guildRoleItems } from '../discord/guildLists.ts';

interface MemberLike {
	id: string;
	nickname: string | null;
	user: { username: string; globalName: string | null };
	displayAvatarURL(options?: { size?: number }): string;
}

export function mapGuildMemberToItem(member: MemberLike): GuildMemberItem {
	return {
		id: member.id,
		displayName: member.nickname ?? member.user.globalName ?? member.user.username,
		username: member.user.username,
		avatarUrl: member.displayAvatarURL({ size: 64 })
	};
}

export function createGuildDataResponder(): RedisBinding {
	return createRedisResponder(guildDataRpc, async ({ guild, request }) => {
		if (request.kind === 'channels') {
			return { channels: guildChannelItems(guild) };
		}

		if (request.kind === 'members') {
			const settled = await Promise.allSettled(
				(request.userIds ?? []).map(async (userId) => {
					const cached = guild.members.cache.get(userId);
					if (cached) return cached;
					return guild.members.fetch(userId);
				})
			);
			const members: GuildMemberItem[] = settled
				.filter((result): result is PromiseFulfilledResult<GuildMember> => result.status === 'fulfilled')
				.map((result) => mapGuildMemberToItem(result.value));
			return { members };
		}

		return { roles: guildRoleItems(guild) };
	});
}
