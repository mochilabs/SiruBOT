import {
	EMBED_FIX_SITES,
	EMBED_FIX_TRANSLATE_LANGS,
	emoji,
	normalizeEmbedFixSites,
	normalizeEmbedFixTranslateLang,
	type EmbedFixSite,
	type EmbedFixTranslateLang
} from '@sirubot/utils';
import type { Guild } from '@sirubot/prisma';
import { ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, StringSelectMenuBuilder } from 'discord.js';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import * as guildChatPolicy from '../../../../services/guildSettings/chatPolicy.ts';
import { readChannelToggle, resolveChannelToggle, type ChatToolName } from '../../../../services/guildSettings/types.ts';
import type { SettingsEntry } from './types.ts';

export const CHAT_TOOLS = ['emojiEnlarge', 'quote', 'embedFix', 'flight'] as const satisfies readonly ChatToolName[];

export const CHAT_TOOL_LABELS: Record<ChatToolName, string> = {
	emojiEnlarge: '이모지 확대',
	quote: '메시지 인용',
	embedFix: '임베드 복구',
	flight: '항공편 조회'
};

export const EMBED_FIX_SITE_LABELS: Record<EmbedFixSite, string> = {
	x: 'X (Twitter)',
	instagram: 'Instagram',
	booth: 'BOOTH',
	tiktok: 'TikTok',
	reddit: 'Reddit',
	pixiv: 'Pixiv',
	threads: 'Threads'
};

export const EMBED_FIX_TRANSLATE_LABELS: Record<EmbedFixTranslateLang, string> = {
	off: '번역 안 함',
	ko: '한국어로 번역',
	en: '영어로 번역',
	ja: '일본어로 번역'
};

export function chatToolEnabledIn(guild: Guild, tool: ChatToolName, channelId: string | undefined): boolean {
	if (!channelId) return false;
	return resolveChannelToggle(readChannelToggle(guild, tool), channelId);
}

const CHAT_TOOL_DESCRIPTIONS: Record<ChatToolName, string> = {
	emojiEnlarge: '이모지 하나만 보내면 크게 보여줘요',
	quote: '메시지 링크를 붙이면 내용을 보여줘요',
	embedFix: '링크 미리보기가 안 나오는 사이트를 대신 보여줘요',
	flight: '항공편 코드를 쓰면 운항 상태를 알려줘요'
};

export const chatToolsActions = {
	selectChatTools: {
		mode: 'chatTools',
		apply: async ({ interaction, guildId, channelId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			const wanted = new Set(interaction.values);
			for (const tool of CHAT_TOOLS) {
				const current = resolveChannelToggle(await guildChatPolicy.getChannelToggle(services.guildService, guildId, tool), channelId);
				if (current === wanted.has(tool)) continue;
				await guildChatPolicy.setChannelFeatureEnabled(services.guildService, guildId, tool, channelId, !current);
			}
		},
		control: {
			screen: 'chatTools',
			row: 'tools',
			build: (guild, ctx) =>
				new StringSelectMenuBuilder()
					.setPlaceholder('켤 채팅 도구를 골라요')
					.setMinValues(0)
					.setMaxValues(CHAT_TOOLS.length)
					.addOptions(
						CHAT_TOOLS.map((tool) => ({
							label: CHAT_TOOL_LABELS[tool],
							description: CHAT_TOOL_DESCRIPTIONS[tool],
							value: tool,
							default: chatToolEnabledIn(guild, tool, ctx.channelId)
						}))
					)
		}
	},
	openEmbedFix: {
		mode: 'embedFix',
		control: {
			screen: 'chatTools',
			row: 'actions',
			when: (guild, ctx) => chatToolEnabledIn(guild, 'embedFix', ctx.channelId),
			build: () => new ButtonBuilder().setLabel('임베드 복구 설정').setEmoji(emoji('link')).setStyle(ButtonStyle.Secondary)
		}
	},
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
					confirmLabel: '바꾸고 기록 지우기'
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
					.setPlaceholder('카운팅 채널을 골라요')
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
			when: (guild) => guild.countingEnabled,
			build: () => new ButtonBuilder().setLabel('카운팅 끄기').setStyle(ButtonStyle.Secondary)
		}
	},
	resetCounting: {
		mode: 'chatTools',
		apply: async ({ interaction, guildId, services }) => {
			const result = await confirmInFollowUp(interaction, {
				title: '카운팅 기록을 지울까요?',
				body: '현재 숫자와 최고 기록이 모두 0으로 돌아가고 되돌릴 수 없어요.',
				confirmLabel: '기록 지우기'
			});
			if (!result.confirmed) return;
			await services.countingState.reset(guildId);
			await result.finish(notice(`${emoji('crown')} 카운팅 기록을 지웠어요. 1부터 다시 세어요.`));
		},
		control: {
			screen: 'chatTools',
			row: 'actions',
			when: (guild) => guild.countingEnabled,
			build: () => new ButtonBuilder().setLabel('카운팅 기록 지우기').setStyle(ButtonStyle.Danger)
		}
	},
	selectEmbedFixSites: {
		mode: 'embedFix',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			await guildChatPolicy.setEmbedFixSites(services.guildService, guildId, interaction.values);
		},
		control: {
			screen: 'embedFix',
			row: 'sites',
			build: (guild) => {
				const active = new Set(normalizeEmbedFixSites(guild.embedFixSites));
				return new StringSelectMenuBuilder()
					.setPlaceholder('복구할 사이트를 골라요')
					.setMinValues(0)
					.setMaxValues(EMBED_FIX_SITES.length)
					.addOptions(
						EMBED_FIX_SITES.map((site) => ({
							label: EMBED_FIX_SITE_LABELS[site],
							value: site,
							default: active.has(site)
						}))
					);
			}
		}
	},
	selectEmbedFixTranslate: {
		mode: 'embedFix',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			await guildChatPolicy.setEmbedFixTranslateLang(services.guildService, guildId, interaction.values[0]);
		},
		control: {
			screen: 'embedFix',
			row: 'translate',
			build: (guild) => {
				const current = normalizeEmbedFixTranslateLang(guild.embedFixTranslateLang);
				return new StringSelectMenuBuilder()
					.setPlaceholder('본문을 번역할 언어를 골라요')
					.setMinValues(1)
					.setMaxValues(1)
					.addOptions(
						EMBED_FIX_TRANSLATE_LANGS.map((lang) => ({
							label: EMBED_FIX_TRANSLATE_LABELS[lang],
							value: lang,
							default: lang === current
						}))
					);
			}
		}
	},
	toggleEmbedFixSuppress: {
		mode: 'embedFix',
		apply: async ({ guildId, services }) => {
			const current = await guildChatPolicy.getChatToolSettings(services.guildService, guildId);
			await guildChatPolicy.setEmbedFixSuppressOriginal(services.guildService, guildId, !current.embedFixSuppressOriginal);
		},
		control: {
			screen: 'embedFix',
			row: 'actions',
			build: (guild) =>
				new ButtonBuilder().setLabel(`원본 임베드 숨김 ${guild.embedFixSuppressOriginal ? '끄기' : '켜기'}`).setStyle(ButtonStyle.Secondary)
		}
	},
	backToChatTools: {
		mode: 'chatTools',
		control: {
			screen: 'embedFix',
			row: 'actions',
			build: () => new ButtonBuilder().setLabel('채팅 유틸로').setStyle(ButtonStyle.Secondary)
		}
	}
} satisfies Record<string, SettingsEntry>;
