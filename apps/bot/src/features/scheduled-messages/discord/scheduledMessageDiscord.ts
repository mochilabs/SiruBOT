import { type Client, type GuildBasedChannel, type MessageCreateOptions, PermissionFlagsBits } from 'discord.js';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { checkSendableGuildChannel, resolveGuildChannel } from '../../../lib/guildChannelChecks.ts';
import type { ChannelProblem, ScheduledMessageDiscordPort } from '../application/scheduledMessageService.ts';

export interface ScheduledMessageDiscordDeps {
	getClient: () => Client;
	logger: AppLogger;
}

const ROLE_MENTION = /<@&(\d{17,20})>/g;
const ALLOWED_ROLES_MAX = 100;

export function scheduledMessageSendOptions(content: string, canMentionRole: (roleId: string) => boolean): MessageCreateOptions {
	const mentioned = new Set([...content.matchAll(ROLE_MENTION)].map((match) => match[1]!));
	return { content, allowedMentions: { parse: ['users'], roles: [...mentioned].filter(canMentionRole).slice(0, ALLOWED_ROLES_MAX) } };
}

// The bot's own permission must not lend the creator role pings they could not make themselves.
async function roleMentionRule(channel: GuildBasedChannel, createdBy: string): Promise<(roleId: string) => boolean> {
	const { guild } = channel;
	const creator = await guild.members.fetch(createdBy).catch(() => null);
	const mentionsAnyRole = Boolean(creator && channel.permissionsFor(creator)?.has(PermissionFlagsBits.MentionEveryone));
	return (roleId) => roleId !== guild.id && (mentionsAnyRole || Boolean(guild.roles.cache.get(roleId)?.mentionable));
}

export function createScheduledMessageDiscord(deps: ScheduledMessageDiscordDeps): ScheduledMessageDiscordPort {
	return {
		checkChannel(guildId, channelId): Promise<ChannelProblem | null> {
			return checkSendableGuildChannel(deps.getClient(), guildId, channelId);
		},

		async send({ guildId, channelId, content, createdBy }) {
			const channel = await resolveGuildChannel(deps.getClient(), channelId);
			if (!channel || channel.guildId !== guildId || !channel.isSendable()) throw new Error('채널을 찾을 수 없어요.');
			await channel.send(scheduledMessageSendOptions(content, await roleMentionRule(channel, createdBy)));
		},

		async notifyCreator(userId, guildId, text) {
			try {
				const client = deps.getClient();
				const user = await client.users.fetch(userId);
				const guildName = client.guilds.cache.get(guildId)?.name ?? guildId;
				await user.send({ content: `**${guildName}**\n${text}`, allowedMentions: { parse: [] } });
				return true;
			} catch (error) {
				deps.logger.debug(`[scheduled-message] 만든 사람 DM 실패 (user ${userId}): ${error}`);
				return false;
			}
		}
	};
}
