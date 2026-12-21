import { emoji, WARN_COLOR } from '@sirubot/utils';
import { ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { AI_ENABLE_CONFIRM } from '../../../../lib/aiEnableConfirm.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import * as guildChatPolicy from '../../../../services/guildSettings/chatPolicy.ts';
import { readChannelToggle } from '../../../../services/guildSettings/types.ts';
import type { SettingsEntry } from './types.ts';

const AI_DEFAULT_OPTIONS = [
	{ value: 'on', label: '기본 켜짐', description: '따로 끄지 않은 채널에서 답해요. 새 채널도 켜져요.' },
	{ value: 'off', label: '기본 꺼짐', description: '따로 켠 채널에서만 답해요. 새 채널은 꺼져요.' }
] as const;

export const aiActions = {
	selectAiMode: {
		mode: 'ai',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			const enable = interaction.values[0] === 'on';
			if (enable && !readChannelToggle(await services.guildService.getGuild(guildId), 'ai').enabled) {
				const result = await confirmInFollowUp(interaction, AI_ENABLE_CONFIRM);
				if (!result.confirmed) return;
				await guildChatPolicy.setFeatureDefaultEnabled(services.guildService, guildId, 'ai', true);
				await result.finish(notice(`${emoji('robot')} AI 채팅을 서버 기본값으로 켰어요.`));
				return;
			}
			await guildChatPolicy.setFeatureDefaultEnabled(services.guildService, guildId, 'ai', enable);
		},
		control: {
			screen: 'ai',
			row: 'mode',
			build: (guild) => {
				const current = readChannelToggle(guild, 'ai').enabled ? 'on' : 'off';
				return new StringSelectMenuBuilder()
					.setPlaceholder('AI 채팅 서버 기본값')
					.setMinValues(1)
					.setMaxValues(1)
					.addOptions(AI_DEFAULT_OPTIONS.map((option) => ({ ...option, default: current === option.value })));
			}
		}
	},
	resetAiHistory: {
		mode: 'ai',
		apply: async ({ interaction, channelId, services }) => {
			if (!interaction.isButton()) return;
			const result = await confirmInFollowUp(interaction, {
				title: '이 채널의 AI 기록을 지울까요?',
				body: '이 채널에서 함께 나눈 AI 대화와 요약을 삭제해요. 개인 AI 기억과 Discord 메시지는 유지돼요.',
				confirmLabel: '기록 지우기'
			});
			if (!result.confirmed) return;
			if (!services.aiChat.acquireChannelTurn(channelId)) {
				await result.finish(notice(`${emoji('error')} 지금 답변 중이에요. 답변이 끝난 뒤 초기화를 다시 실행해 주세요.`, WARN_COLOR));
				return;
			}
			try {
				await services.aiChatHistory.clearChannelHistory(channelId);
			} finally {
				services.aiChat.releaseChannelTurn(channelId);
			}
			await result.finish(notice(`${emoji('trash')} 이 채널의 AI 대화와 요약을 지웠어요. 봇을 멘션하면 새 대화를 시작해요.`));
		},
		control: {
			screen: 'ai',
			row: 'actions',
			build: () => new ButtonBuilder().setEmoji(emoji('trash')).setLabel('이 채널 대화 기록 초기화').setStyle(ButtonStyle.Danger)
		}
	}
} satisfies Record<string, SettingsEntry>;
