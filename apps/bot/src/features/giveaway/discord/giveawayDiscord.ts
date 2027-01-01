import type { Client } from 'discord.js';
import type { GiveawayMemberFacts } from '@sirubot/utils/giveaway';
import type { AppLogger } from '../../../lib/appLogger.ts';
import {
	checkSendableGuildChannel,
	fetchGuildMembersChunked,
	resolveGuildChannel,
	type GuildChannelProblem
} from '../../../lib/guildChannelChecks.ts';
import type { GiveawayDiscordPort } from '../application/giveawayService.ts';
import { giveawayAnnouncement, giveawayCardMessage } from './views/giveawayViews.ts';

export interface GiveawayDiscordDeps {
	getClient: () => Client;
	logger: AppLogger;
}

const CHANNEL_PROBLEM_MESSAGES: Record<GuildChannelProblem, string> = {
	missing: '채널을 찾을 수 없어요. 지워졌거나 시루가 볼 수 없는 채널이에요.',
	'wrong-guild': '이 서버의 채널이 아니에요.',
	'not-text': '메시지를 보낼 수 있는 텍스트 채널이나 공지 채널이 아니에요.',
	'no-view': '시루가 이 채널을 볼 수 없어요. 채널 보기 권한이 필요해요.',
	'no-send': '시루가 이 채널에 메시지를 보낼 수 없어요. 메시지 보내기 권한이 필요해요.'
};

const isUnknown = (error: unknown) =>
	typeof error === 'object' && error !== null && 'code' in error && (error.code === 10003 || error.code === 10008);

export function createGiveawayDiscord(deps: GiveawayDiscordDeps): GiveawayDiscordPort {
	return {
		async checkChannel(guildId, channelId) {
			const problem = await checkSendableGuildChannel(deps.getClient(), guildId, channelId);
			return problem ? CHANNEL_PROBLEM_MESSAGES[problem] : null;
		},

		async publish(channelId, card) {
			const channel = await resolveGuildChannel(deps.getClient(), channelId);
			if (!channel || !channel.isSendable()) throw new Error('채널을 찾을 수 없어요.');
			const message = await channel.send(giveawayCardMessage(card));
			return message.id;
		},

		async deleteCard(channelId, messageId) {
			const channel = await resolveGuildChannel(deps.getClient(), channelId);
			if (!channel || !channel.isTextBased()) return;
			const message = await channel.messages.fetch(messageId).catch(() => null);
			await message?.delete().catch(() => undefined);
		},

		async updateCard(channelId, messageId, card) {
			try {
				const channel = await resolveGuildChannel(deps.getClient(), channelId);
				if (!channel || !channel.isTextBased()) return 'gone';
				const message = await channel.messages.fetch(messageId);
				await message.edit(giveawayCardMessage(card));
				return 'ok';
			} catch (error) {
				if (isUnknown(error)) return 'gone';
				deps.logger.warn(`[giveaway] 카드 수정 실패 (${channelId}/${messageId}): ${error instanceof Error ? error.message : String(error)}`);
				return 'failed';
			}
		},

		async announce(channelId, messageId, card, kind, newWinnerIds) {
			const channel = await resolveGuildChannel(deps.getClient(), channelId);
			if (!channel || !channel.isSendable()) return 'gone';
			await channel.send({
				content: giveawayAnnouncement(card, kind, newWinnerIds),
				// 당첨자에게만 알림이 가요
				allowedMentions: { users: [...newWinnerIds] },
				...(messageId ? { reply: { messageReference: messageId, failIfNotExists: false } } : {})
			});
			return 'ok';
		},

		async fetchMembers(guildId, userIds) {
			const guild = deps.getClient().guilds.cache.get(guildId);
			const result = new Map<string, GiveawayMemberFacts>();
			if (!guild) return result;
			const members = await fetchGuildMembersChunked(guild, userIds);
			for (const id of userIds) {
				const member = members.get(id);
				if (!member) continue;
				result.set(id, {
					roleIds: [...member.roles.cache.keys()],
					joinedAt: member.joinedAt,
					accountCreatedAt: member.user.createdAt
				});
			}
			return result;
		}
	};
}
