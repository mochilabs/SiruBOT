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
import type { ChatToolsSubpage, SettingsContext, SettingsEntry } from './types.ts';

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

const CHAT_TOOLS_SUBPAGE_OPTIONS: Array<{ value: ChatToolsSubpage; emoji: string; label: string; description: string }> = [
	{ value: 'chatTools', emoji: emoji('sparkle'), label: '채팅 유틸·카운팅', description: '이모지 확대, 인용, 항공편, 카운팅' },
	{ value: 'tts', emoji: emoji('speech'), label: 'TTS 낭독', description: '채널 낭독, 입퇴장 알림, 자동 입장' },
	{ value: 'embedFix', emoji: emoji('link'), label: '임베드 복구', description: '복구할 사이트, 원본 숨김, 번역 언어' }
];

export function buildChatToolsSubNav(current: ChatToolsSubpage): StringSelectMenuBuilder {
	return new StringSelectMenuBuilder()
		.setPlaceholder('채팅 유틸 설정 페이지 이동')
		.setMinValues(1)
		.setMaxValues(1)
		.addOptions(CHAT_TOOLS_SUBPAGE_OPTIONS.map((option) => ({ ...option, default: option.value === current })));
}

export function chatToolEnabledIn(guild: Guild, tool: ChatToolName, channelId: string | undefined): boolean {
	if (!channelId) return false;
	return resolveChannelToggle(readChannelToggle(guild, tool), channelId);
}

export function ttsEnabledIn(guild: Guild, channelId: string | undefined): boolean {
	if (!channelId) return false;
	return resolveChannelToggle(readChannelToggle(guild, 'tts'), channelId);
}

function ttsUnavailable() {
	return { notice: `${emoji('error')} TTS 서버에 연결하지 못해서 켤 수 없어요.`, warn: true };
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
	},
	resetCounting: {
		mode: 'chatTools',
		apply: async ({ interaction, guildId, services }) => {
			const result = await confirmInFollowUp(interaction, {
				title: '카운팅 기록을 초기화할까요?',
				body: '현재 숫자와 최고 기록이 모두 0으로 돌아가고 되돌릴 수 없어요.',
				confirmLabel: '기록 초기화',
				confirmStyle: 'danger'
			});
			if (!result.confirmed) return;
			await services.countingState.reset(guildId);
			await result.finish(notice(`${emoji('crown')} 카운팅 기록을 0으로 초기화했어요.`));
		},
		control: {
			screen: 'chatTools',
			row: 'actions',
			build: (guild) => new ButtonBuilder().setLabel('기록 초기화').setStyle(ButtonStyle.Secondary).setDisabled(!guild.countingEnabled)
		}
	},
	toggleTtsChannel: {
		mode: 'tts',
		apply: async ({ guildId, channelId, services }) => {
			const current = await guildChatPolicy.getTtsSettings(services.guildService, guildId);
			const next = !resolveChannelToggle(current, channelId);
			if (next && !services.ttsService.isEnabled()) {
				return ttsUnavailable();
			}
			await guildChatPolicy.setChannelFeatureEnabled(services.guildService, guildId, 'tts', channelId, next);
			return undefined;
		},
		control: {
			screen: 'tts',
			row: 'toggles',
			build: (guild, ctx) =>
				new ButtonBuilder().setLabel(`이 채널 낭독 ${ttsEnabledIn(guild, ctx.channelId) ? '끄기' : '켜기'}`).setStyle(ButtonStyle.Secondary)
		}
	},
	toggleTtsJoin: {
		mode: 'tts',
		apply: async ({ guildId, services }) => {
			const current = await guildChatPolicy.getTtsJoinAnnounce(services.guildService, guildId);
			if (!current && !services.ttsService.isEnabled()) return ttsUnavailable();
			await guildChatPolicy.setTtsJoinAnnounce(services.guildService, guildId, !current);
			return undefined;
		},
		control: {
			screen: 'tts',
			row: 'toggles',
			build: (guild) => new ButtonBuilder().setLabel(`입장 알림 ${guild.ttsJoinAnnounce ? '끄기' : '켜기'}`).setStyle(ButtonStyle.Secondary)
		}
	},
	toggleTtsLeave: {
		mode: 'tts',
		apply: async ({ guildId, services }) => {
			const current = await guildChatPolicy.getTtsLeaveAnnounce(services.guildService, guildId);
			if (!current && !services.ttsService.isEnabled()) return ttsUnavailable();
			await guildChatPolicy.setTtsLeaveAnnounce(services.guildService, guildId, !current);
			return undefined;
		},
		control: {
			screen: 'tts',
			row: 'toggles',
			build: (guild) => new ButtonBuilder().setLabel(`퇴장 알림 ${guild.ttsLeaveAnnounce ? '끄기' : '켜기'}`).setStyle(ButtonStyle.Secondary)
		}
	},
	toggleTtsAutoJoin: {
		mode: 'tts',
		apply: async ({ guildId, services }) => {
			const current = await guildChatPolicy.getTtsAutoJoin(services.guildService, guildId);
			if (!current && !services.ttsService.isEnabled()) return ttsUnavailable();
			await guildChatPolicy.setTtsAutoJoin(services.guildService, guildId, !current);
			return undefined;
		},
		control: {
			screen: 'tts',
			row: 'toggles',
			build: (guild) => new ButtonBuilder().setLabel(`자동 입장 ${guild.ttsAutoJoin ? '끄기' : '켜기'}`).setStyle(ButtonStyle.Secondary)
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
					.setPlaceholder('임베드 복구할 사이트를 골라요')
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
					.setPlaceholder('임베드 본문 번역 언어')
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
	}
} satisfies Record<string, SettingsEntry>;
