import type { Client, MessageCreateOptions } from 'discord.js';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { checkSendableGuildChannel, resolveGuildChannel } from '../../../lib/guildChannelChecks.ts';
import type { ChannelProblem, ScheduledMessageDiscordPort } from '../application/scheduledMessageService.ts';

export interface ScheduledMessageDiscordDeps {
	getClient: () => Client;
	logger: AppLogger;
}

// @everyone/@here는 parse에서 제외해 이중으로 차단해요
export function scheduledMessageSendOptions(content: string): MessageCreateOptions {
	return { content, allowedMentions: { parse: ['users', 'roles'] } };
}

export function createScheduledMessageDiscord(deps: ScheduledMessageDiscordDeps): ScheduledMessageDiscordPort {
	return {
		checkChannel(guildId, channelId): Promise<ChannelProblem | null> {
			return checkSendableGuildChannel(deps.getClient(), guildId, channelId);
		},

		async send(channelId, content) {
			const channel = await resolveGuildChannel(deps.getClient(), channelId);
			if (!channel || !channel.isSendable()) throw new Error('채널을 찾을 수 없어요.');
			await channel.send(scheduledMessageSendOptions(content));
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
