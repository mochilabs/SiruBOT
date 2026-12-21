import { emoji } from '@sirubot/utils';
import type { Guild } from '@sirubot/prisma';
import { ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType } from 'discord.js';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import * as guildChatPolicy from '../../../../services/guildSettings/chatPolicy.ts';
import { readChannelToggle, resolveChannelToggle, type ChatToolName } from '../../../../services/guildSettings/types.ts';
import type { SettingsContext, SettingsEntry } from './types.ts';

export const CHAT_TOOL_LABELS: Record<ChatToolName, string> = {
	emojiEnlarge: '이모지 확대',
	quote: '메시지 인용',
	embedFix: '임베드 복구',
	flight: '항공편 조회'
};

export function chatToolEnabledIn(guild: Guild, tool: ChatToolName, channelId: string | undefined): boolean {
	if (!channelId) return false;
	return resolveChannelToggle(readChannelToggle(guild, tool), channelId);
}

/** Flips only this channel's value; the server default and other channels stay as they are. */
function toggleTool(tool: ChatToolName) {
	return async ({ guildId, channelId, services }: SettingsContext) => {
		const current = await guildChatPolicy.getChannelToggle(services.guildService, guildId, tool);
		await guildChatPolicy.setChannelFeatureEnabled(services.guildService, guildId, tool, channelId, !resolveChannelToggle(current, channelId));
	};
}

function toolButton(tool: ChatToolName) {
	return {
		screen: 'chatTools' as const,
		row: 'tools',
		build: (guild: Guild, ctx: { channelId?: string }) =>
			new ButtonBuilder()
				.setLabel(`${CHAT_TOOL_LABELS[tool]} ${chatToolEnabledIn(guild, tool, ctx.channelId) ? '끄기' : '켜기'}`)
				.setStyle(ButtonStyle.Secondary)
	};
}

export const chatToolsActions = {
	toggleEmojiEnlarge: { mode: 'chatTools', apply: toggleTool('emojiEnlarge'), control: toolButton('emojiEnlarge') },
	toggleQuote: { mode: 'chatTools', apply: toggleTool('quote'), control: toolButton('quote') },
	toggleEmbedFix: { mode: 'chatTools', apply: toggleTool('embedFix'), control: toolButton('embedFix') },
	toggleFlight: { mode: 'chatTools', apply: toggleTool('flight'), control: toolButton('flight') },
	selectCountingChannel: {
		mode: 'chatTools',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isChannelSelectMenu()) return;
			const channelId = interaction.values[0];
			const guild = await services.guildService.getGuild(guildId);
			if (guild.countingEnabled && guild.countingChannelId === channelId) {
				return { notice: `${emoji('info')} 이미 <#${channelId}> 채널에서 카운팅 중이에요. 기록은 그대로예요.` };
			}
			if (guild.countingChannelId === channelId) {
				await guildChatPolicy.setCountingChannel(services.guildService, guildId, channelId);
				return { notice: `${emoji('crown')} <#${channelId}> 채널에서 카운팅을 다시 시작해요. 이전 기록을 이어가요.` };
			}
			if (guild.countingEnabled) {
				const result = await confirmInFollowUp(interaction, {
					title: '카운팅 채널을 바꿀까요?',
					body: `<#${guild.countingChannelId}> 대신 <#${channelId}> 채널에서 숫자를 세요.\n지금까지의 기록(현재 숫자와 최고 기록)은 0으로 새로 시작하고 되돌릴 수 없어요.`,
					confirmLabel: '바꾸고 기록 초기화'
				});
				if (!result.confirmed) return;
				await guildChatPolicy.setCountingChannel(services.guildService, guildId, channelId);
				await services.countingState.reset(guildId);
				await result.finish(notice(`${emoji('crown')} <#${channelId}> 채널에서 1부터 차례로 숫자를 세어요. 기록은 0으로 새로 시작했어요.`));
				return;
			}
			await guildChatPolicy.setCountingChannel(services.guildService, guildId, channelId);
			await services.countingState.reset(guildId);
			return { notice: `${emoji('crown')} <#${channelId}> 채널에서 1부터 차례로 숫자를 세어요. 기록은 0으로 새로 시작했어요.` };
		},
		control: {
			screen: 'chatTools',
			row: 'counting',
			build: () =>
				new ChannelSelectMenuBuilder()
					.setPlaceholder('카운팅 채널을 선택하세요')
					.setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
		}
	},
	disableCounting: {
		mode: 'chatTools',
		apply: async ({ guildId, services }) => {
			await guildChatPolicy.setCountingEnabled(services.guildService, guildId, false);
			return { notice: `${emoji('info')} 카운팅을 껐어요. 기록은 남겨 뒀어요. 같은 채널을 다시 고르면 이어서 세요.` };
		},
		control: {
			screen: 'chatTools',
			row: 'actions',
			build: (guild) => new ButtonBuilder().setLabel('카운팅 끄기').setStyle(ButtonStyle.Danger).setDisabled(!guild.countingEnabled)
		}
	}
} satisfies Record<string, SettingsEntry>;
