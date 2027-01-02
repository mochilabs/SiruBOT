import { emoji, GUILD_SETTINGS_INVALIDATE_CHANNEL } from '@sirubot/utils';
import { wrapRedisMessage } from '@sirubot/utils/redisEnvelope';
import { BOT_MODULES, isModuleDisabled } from '@sirubot/utils/modules';
import { transitionMode, TRANSITION_STATUS_LABELS } from '@sirubot/utils/mixerTransition';
import { getConfig } from '../../../../lib/config.ts';
import {
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	MessageFlags,
	RoleSelectMenuBuilder,
	StringSelectMenuBuilder
} from 'discord.js';
import { RepeatMode } from 'lavalink-client';
import { queueRelatedUpfront } from '../../lavalink/autoPlayRelated.ts';
import { confirmInFollowUp, type ConfirmResult } from '../../../../lib/confirmation.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { notice } from '../../../../lib/notice.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';
import * as guildJtc from '../../../../services/guildSettings/jtc.ts';
import * as guildModules from '../../../../services/guildSettings/modules.ts';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import { readChannelToggle } from '../../../../services/guildSettings/types.ts';
import { channelToggleSummary, SPONSORBLOCK_SEGMENTS, sponsorBlockSegmentEmoji } from './labels.ts';
import { jtcTemplateModal } from './modals.ts';
import { SETTINGS_PAGES, type MusicSubpage, type SettingsEntry, type SettingsScreen } from './types.ts';
import type { Guild } from '@sirubot/prisma';
import { onOff } from '../../../../lib/onOff.ts';

export function musicNavDescription(
	guild: Pick<Guild, 'sponsorBlockSegments' | 'djRoleId' | 'silenceSkip'> & Parameters<typeof transitionMode>[0]
): string {
	const sponsorBlock = guild.sponsorBlockSegments.length > 0 ? `스폰서블록 ${guild.sponsorBlockSegments.length}개 구간` : '스폰서블록 꺼짐';
	return `곡 전환 ${TRANSITION_STATUS_LABELS[transitionMode(guild)]}, 무음 스킵 ${onOff(guild.silenceSkip)}, DJ ${guild.djRoleId ? '설정됨' : '미설정'}, ${sponsorBlock}`;
}

const MUSIC_SUBPAGE_OPTIONS: Array<{ value: MusicSubpage; emoji: string; label: string; description: string }> = [
	{ value: 'music', emoji: emoji('music_note'), label: '재생', description: '컨트롤러, 추천 곡, 반복 모드' },
	{ value: 'audio', emoji: emoji('spectrum'), label: '곡 전환과 오디오', description: '전환, 무음 스킵, 크로스페이드, 정규화, 안내' },
	{ value: 'sponsorblock', emoji: emoji('arrow_forward'), label: '스폰서블록', description: '건너뛸 구간 유형' },
	{ value: 'dj', emoji: emoji('cd'), label: 'DJ 역할', description: '제어 권한을 가진 역할' }
];

export function buildMusicSubNav(current: MusicSubpage): StringSelectMenuBuilder {
	return new StringSelectMenuBuilder()
		.setPlaceholder('다른 음악 설정을 골라요')
		.setMinValues(1)
		.setMaxValues(1)
		.addOptions(
			MUSIC_SUBPAGE_OPTIONS.map((option) => ({
				...option,
				label: `음악 설정: ${option.label}`,
				default: option.value === current
			}))
		);
}

/** 고정 패널이 없거나 봇에서 기능을 꺼 두면 눌러도 바뀌는 게 없어서 보여주지 않아요. */
export const canUsePanelLyrics = (guild: Pick<Guild, 'panelChannelId'>): boolean => Boolean(guild.panelChannelId) && getConfig().notifier.panelLyrics;

export const coreActions = {
	navigate: {
		mode: ({ interaction }): SettingsScreen => {
			if (!interaction.isStringSelectMenu()) return 'main';
			const target = interaction.values[0];
			return (SETTINGS_PAGES as readonly string[]).includes(target) ? (target as SettingsScreen) : 'main';
		},
		control: {
			screen: 'main',
			row: 'nav',
			build: (guild) => {
				const channelDescription = guild.panelChannelId
					? guild.voiceChannelId
						? '패널과 음성 채널 설정됨'
						: '패널 채널 설정됨'
					: guild.voiceChannelId
						? '음성 채널 설정됨'
						: '채널 미설정';
				const aiSummary = channelToggleSummary(readChannelToggle(guild, 'ai'));
				return new StringSelectMenuBuilder()
					.setPlaceholder('바꿀 설정을 골라요')
					.setMinValues(1)
					.setMaxValues(1)
					.addOptions([
						{ value: 'music', emoji: emoji('music_note'), label: '음악', description: musicNavDescription(guild) },
						{ value: 'channel', emoji: emoji('scroll'), label: '채널 설정', description: channelDescription },
						{ value: 'jtc', emoji: emoji('volume_up'), label: '임시 음성', description: onOff(guild.jtcEnabled) },
						{ value: 'ai', emoji: emoji('robot'), label: 'AI 채팅', description: aiSummary },
						{
							value: 'chatTools',
							emoji: emoji('sparkle'),
							label: '채팅 유틸과 카운팅',
							description: '이모지 확대, 인용, 임베드 복구, 카운팅'
						},
						{ value: 'tts', emoji: emoji('speech'), label: '채팅 읽어주기', description: '채널별 읽어주기, 입장과 퇴장 알림, 자동 입장' },
						{ value: 'rolePanels', emoji: emoji('mask'), label: '역할 패널', description: '버튼으로 역할을 받는 패널 올리기' },
						{ value: 'ticket', emoji: emoji('ticket'), label: '티켓', description: '문의용 패널 올리기' },
						{ value: 'security', emoji: emoji('shield'), label: '보안', description: '도배 차단, 허니팟, 보안 메시지 꾸미기' }
					]);
			}
		}
	},
	back: { mode: 'main', control: null },
	selectModules: {
		mode: 'main',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			const enabled = new Set(interaction.values);
			const disabled = BOT_MODULES.filter((m) => m.toggleable && !enabled.has(m.id)).map((m) => m.id);
			await guildModules.setDisabledModules(services.guildService, guildId, disabled);
			services.redisStore?.publish(
				GUILD_SETTINGS_INVALIDATE_CHANNEL,
				wrapRedisMessage(getConfig().redis.signing, GUILD_SETTINGS_INVALIDATE_CHANNEL, { guildId }),
				`Guild settings invalidate (guild ${guildId})`
			);
		},
		control: {
			screen: 'main',
			row: 'modules',
			build: (guild) => {
				const toggleable = BOT_MODULES.filter((m) => m.toggleable);
				return new StringSelectMenuBuilder()
					.setPlaceholder('이 서버에서 쓸 기능을 골라요')
					.setMinValues(0)
					.setMaxValues(toggleable.length)
					.addOptions(
						toggleable.map((m) => ({
							label: m.label,
							value: m.id,
							emoji: emoji(m.appEmoji, m.emoji),
							description: m.description,
							default: !isModuleDisabled(guild.disabledModules, m.id)
						}))
					);
			}
		}
	},
	toggleController: {
		mode: 'music',
		apply: async ({ guildId, services }) => {
			const guild = await services.guildService.getGuild(guildId);
			const next = !guild.enableController;
			await guildPlayback.setEnableController(services.guildService, guildId, next);
			if (!next) {
				const player = services.audio?.getPlayer(guildId);
				if (player && (!guild.panelChannelId || player.textChannelId !== guild.panelChannelId)) {
					await services.lavalink?.playerNotifier?.deleteController?.(player);
				}
			}
		},
		control: {
			screen: 'music',
			row: 'toggles',
			build: (guild) =>
				new ButtonBuilder()
					.setEmoji(emoji('spectrum'))
					.setLabel(guild.enableController ? '컨트롤러 끄기' : '컨트롤러 켜기')
					.setStyle(ButtonStyle.Secondary)
		}
	},
	toggleRelated: {
		mode: 'music',
		apply: async ({ guildId, services }) => {
			const guild = await services.guildService.getGuild(guildId);
			const next = !guild.related;
			await guildPlayback.setRelated(services.guildService, guildId, next);
			if (next) {
				const player = services.audio.getPlayer(guildId);
				const currentTrack = player?.queue.current;
				if (player?.playing && currentTrack && player.queue.tracks.length === 0) {
					void queueRelatedUpfront(services.lavalink, player, currentTrack).catch((error) => {
						services.logger.warn(`[mixer] related pre-add failed (guild ${guildId}): ${error}`);
					});
				}
			}
		},
		control: {
			screen: 'music',
			row: 'toggles',
			build: (guild) =>
				new ButtonBuilder()
					.setEmoji(emoji('autoplay'))
					.setLabel(guild.related ? '자동재생 끄기' : '자동재생 켜기')
					.setStyle(ButtonStyle.Secondary)
		}
	},
	toggleRepeat: {
		mode: 'music',
		apply: async ({ guildId, services }) => {
			const guild = await services.guildService.getGuild(guildId);
			const current = guild.repeat as RepeatMode;
			const next: RepeatMode = current === 'off' ? 'track' : current === 'track' ? 'queue' : 'off';
			await guildPlayback.setRepeat(services.guildService, guildId, next);

			const player = services.audio.players.get(guildId);
			if (player) {
				await player.setRepeatMode(next);
				await services.mixerService.clearNext(player).catch(() => null);
			}
		},
		control: {
			screen: 'music',
			row: 'toggles',
			build: (guild) =>
				new ButtonBuilder()
					.setEmoji(emoji('repeat'))
					.setLabel(guild.repeat === 'off' ? '한 곡 반복 켜기' : guild.repeat === 'track' ? '전체 반복 켜기' : '반복 끄기')
					.setStyle(ButtonStyle.Secondary)
		}
	},
	togglePanelLyrics: {
		mode: 'music',
		apply: async ({ guildId, services }) => {
			const guild = await services.guildService.getGuild(guildId);
			const enabled = await guildPlayback.setPanelLyrics(services.guildService, guildId, !guild.panelLyrics);
			const player = services.audio.getPlayer(guildId);
			if (player) services.lavalink.playerNotifier.updateController(player);
			return {
				notice: enabled
					? `${emoji('success')} 고정 패널에 지금 부르는 가사를 보여줘요. 시간이 맞는 가사가 있는 곡에서만 나와요.`
					: `${emoji('success')} 고정 패널에서 가사를 숨겼어요.`
			};
		},
		control: {
			screen: 'music',
			row: 'toggles',
			when: canUsePanelLyrics,
			build: (guild) =>
				new ButtonBuilder()
					.setEmoji(emoji('mic'))
					.setLabel(guild.panelLyrics ? '패널 가사 끄기' : '패널 가사 켜기')
					.setStyle(ButtonStyle.Secondary)
		}
	},
	toggleFairQueue: {
		mode: 'music',
		apply: async ({ guildId, services }) => {
			const guild = await services.guildService.getGuild(guildId);
			await guildPlayback.setFairQueue(services.guildService, guildId, !guild.fairQueueEnabled);
		},
		control: {
			screen: 'music',
			row: 'toggles',
			build: (guild) =>
				new ButtonBuilder()
					.setEmoji(emoji('queue'))
					.setLabel(guild.fairQueueEnabled ? '페어큐 끄기' : '페어큐 켜기')
					.setStyle(ButtonStyle.Secondary)
		}
	},
	toggleJtc: {
		mode: 'jtc',
		apply: async ({ guildId, services }) => {
			const settings = await guildJtc.getJtcSettings(services.guildService, guildId);
			if (settings.enabled || settings.markerChannelId) {
				await guildJtc.setJtcEnabled(services.guildService, guildId, !settings.enabled);
			}
		},
		control: {
			screen: 'jtc',
			row: 'actions',
			build: (guild) =>
				new ButtonBuilder()
					.setLabel(guild.jtcEnabled ? '임시 음성 끄기' : '임시 음성 켜기')
					.setStyle(guild.jtcEnabled ? ButtonStyle.Secondary : ButtonStyle.Primary)
					.setDisabled(!guild.jtcMarkerChannelId && !guild.jtcEnabled)
		}
	},
	selectSponsorblock: {
		mode: 'sponsorblock',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			await guildPlayback.setSponsorBlockSegments(services.guildService, guildId, interaction.values);
			const player = services.audio.players.get(guildId);
			if (player) services.sponsorBlockService.refreshSettings(player);
		},
		control: {
			screen: 'sponsorblock',
			row: 'segments',
			build: (guild) =>
				new StringSelectMenuBuilder()
					.setPlaceholder('건너뛸 구간 유형을 골라요')
					.setMinValues(0)
					.setMaxValues(SPONSORBLOCK_SEGMENTS.length)
					.addOptions(
						SPONSORBLOCK_SEGMENTS.map((segment) => ({
							label: segment.label,
							value: segment.name,
							emoji: sponsorBlockSegmentEmoji(segment),
							description: segment.description,
							default: guild.sponsorBlockSegments.includes(segment.name)
						}))
					)
		}
	},
	selectDj: {
		mode: 'dj',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isRoleSelectMenu()) return;
			await guildPlayback.setDJRole(services.guildService, guildId, interaction.values[0]);
		},
		control: {
			screen: 'dj',
			row: 'pick',
			build: () => new RoleSelectMenuBuilder().setPlaceholder('DJ 역할을 골라요')
		}
	},
	removeDj: {
		mode: 'dj',
		apply: async ({ guildId, services }) => {
			await guildPlayback.setDJRole(services.guildService, guildId, null);
		},
		control: {
			screen: 'dj',
			row: 'actions',
			when: (guild) => Boolean(guild.djRoleId),
			build: () => new ButtonBuilder().setLabel('DJ 역할 해제').setStyle(ButtonStyle.Secondary)
		}
	},
	selectText: {
		mode: 'channel',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isChannelSelectMenu()) return;
			const previous = await guildChannels.getPanelChannel(services.guildService, guildId);
			await guildChannels.setPanelChannel(services.guildService, guildId, interaction.values[0]);
			await services.lavalink.playerNotifier.syncPanel(guildId, previous);
		},
		control: {
			screen: 'channel',
			row: 'text',
			build: () => new ChannelSelectMenuBuilder().setPlaceholder('고정 패널 채널을 골라요').setChannelTypes(ChannelType.GuildText)
		}
	},
	selectVoice: {
		mode: 'channel',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isChannelSelectMenu()) return;
			await guildChannels.setDefaultVoiceChannel(services.guildService, guildId, interaction.values[0]);
		},
		control: {
			screen: 'channel',
			row: 'voice',
			build: () =>
				new ChannelSelectMenuBuilder()
					.setPlaceholder('기본 음성 채널을 골라요')
					.setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
		}
	},
	selectInputMode: {
		mode: 'channel',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			await guildChannels.setPanelInputMode(services.guildService, guildId, interaction.values[0] === 'select' ? 'select' : 'play');
			await services.lavalink.playerNotifier.syncPanel(guildId, null);
		},
		control: {
			screen: 'channel',
			row: 'inputMode',
			build: (guild) =>
				new StringSelectMenuBuilder()
					.setPlaceholder('글을 썼을 때 할 일을 골라요')
					.setMinValues(1)
					.setMaxValues(1)
					.addOptions([
						{
							emoji: emoji('arrow_forward'),
							label: '글을 쓰면: 첫 결과 바로 재생',
							value: 'play',
							default: guild.panelInputMode !== 'select'
						},
						{
							emoji: emoji('clipboard'),
							label: '글을 쓰면: 5개 중에서 고르기',
							value: 'select',
							default: guild.panelInputMode === 'select'
						}
					])
		}
	},
	removeText: {
		mode: 'channel',
		apply: async ({ guildId, services }) => {
			const previous = await guildChannels.getPanelChannel(services.guildService, guildId);
			await guildChannels.setPanelChannel(services.guildService, guildId, null);
			await services.lavalink.playerNotifier.syncPanel(guildId, previous);
		},
		control: {
			screen: 'channel',
			row: 'actions',
			when: (guild) => Boolean(guild.panelChannelId),
			build: () => new ButtonBuilder().setLabel('고정 패널 해제').setStyle(ButtonStyle.Secondary)
		}
	},
	removeVoice: {
		mode: 'channel',
		apply: async ({ guildId, services }) => {
			await guildChannels.setDefaultVoiceChannel(services.guildService, guildId, null);
		},
		control: {
			screen: 'channel',
			row: 'actions',
			when: (guild) => Boolean(guild.voiceChannelId),
			build: () => new ButtonBuilder().setLabel('음성 채널 해제').setStyle(ButtonStyle.Secondary)
		}
	},
	selectJtcCategory: {
		mode: 'jtc',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isChannelSelectMenu()) return;
			const categoryId = interaction.values[0];
			const settings = await guildJtc.getJtcSettings(services.guildService, guildId);
			// 생성 채널을 손으로 지웠으면 설정에는 남아 있어도 다시 만들어야 해요.
			const hasMarker = Boolean(settings.markerChannelId && interaction.guild?.channels.cache.has(settings.markerChannelId));
			if (hasMarker && settings.categoryId === categoryId) {
				return { notice: `${emoji('info')} 이미 이 카테고리에서 방을 만들고 있어요.` };
			}
			let confirmation: ConfirmResult | null = null;
			if (hasMarker) {
				confirmation = await confirmInFollowUp(interaction, {
					title: '방을 만들 카테고리를 바꿀까요?',
					body: `<#${categoryId}> 카테고리에 입장용 채널을 새로 만들어요. 기존 <#${settings.markerChannelId}>에서는 이제 방을 만들지 않아요. 이미 만든 방은 빌 때까지 그대로 있어요.`,
					confirmLabel: '바꾸기',
					confirmStyle: 'primary'
				});
				if (!confirmation.confirmed) return;
			}
			try {
				const newMarkerId = await services.tempVoiceService.setupMarkerChannel(guildId, categoryId);
				if (confirmation?.confirmed) {
					await confirmation.finish(notice(`${emoji('volume_up')} 이제 <#${newMarkerId}>에 들어가면 방을 만들어요.`));
				}
			} catch (error) {
				services.logger.error(`[tempVoice] marker setup failed (guild ${guildId}): ${error}`);
				await interaction.followUp({
					flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
					components: [errorView(`${emoji('error')} 카테고리를 설정하지 못했어요. 시루에게 채널 관리 권한이 있는지 확인해 주세요.`)]
				});
			}
			return undefined;
		},
		control: {
			screen: 'jtc',
			row: 'category',
			build: () => new ChannelSelectMenuBuilder().setChannelTypes(ChannelType.GuildCategory).setPlaceholder('방을 만들 카테고리를 골라요')
		}
	},
	selectJtcLimit: {
		mode: 'jtc',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			await guildJtc.setJtcUserLimit(services.guildService, guildId, Number(interaction.values[0]));
		},
		control: {
			screen: 'jtc',
			row: 'limit',
			when: (guild) => guild.jtcEnabled,
			build: (guild) =>
				new StringSelectMenuBuilder()
					.setPlaceholder('입장 인원을 골라요')
					.setMinValues(1)
					.setMaxValues(1)
					.addOptions(
						[0, 1, 2, 3, 5, 10].map((value) => ({
							label: value === 0 ? '무제한' : `${value}명`,
							value: String(value),
							default: guild.jtcUserLimit === value
						}))
					)
		}
	},
	jtcTemplate: {
		preDefer: async ({ interaction, guildId, services }) => {
			const settings = await guildJtc.getJtcSettings(services.guildService, guildId);
			await interaction.showModal(jtcTemplateModal(settings.template));
		},
		control: {
			screen: 'jtc',
			row: 'actions',
			when: (guild) => guild.jtcEnabled,
			build: () => new ButtonBuilder().setLabel('방 이름 수정').setEmoji(emoji('speech')).setStyle(ButtonStyle.Secondary)
		}
	}
} satisfies Record<string, SettingsEntry>;

export function buildBackButton(): ButtonBuilder {
	return new ButtonBuilder().setLabel('설정으로').setStyle(ButtonStyle.Secondary);
}
