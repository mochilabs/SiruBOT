import { emoji } from '@sirubot/utils';
import type { Guild } from '@sirubot/prisma';
import { ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType } from 'discord.js';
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
			await guildChatPolicy.setCountingChannel(services.guildService, guildId, interaction.values[0]);
			await services.countingState.reset(guildId);
			return { notice: `${emoji('crown')} <#${interaction.values[0]}> 채널에서 1부터 차례로 숫자를 세어요. 기록은 0으로 새로 시작했어요.` };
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
			await services.countingState.reset(guildId);
		},
		control: {
			screen: 'chatTools',
			row: 'actions',
			build: (guild) => new ButtonBuilder().setLabel('카운팅 끄기').setStyle(ButtonStyle.Danger).setDisabled(!guild.countingEnabled)
		}
	}
} satisfies Record<string, SettingsEntry>;
