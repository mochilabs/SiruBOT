import { emoji } from '@sirubot/utils';
import { isTransitionMode, transitionMode, TRANSITION_LABELS, TRANSITION_MODES } from '@sirubot/utils/mixerTransition';
import { ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import * as guildMixer from '../../../../services/guildSettings/mixer.ts';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import { ANNOUNCE_MODE_DESCRIPTIONS, ANNOUNCE_MODE_LABELS } from './labels.ts';
import { applyMixerToPlayer } from './mixerApply.ts';
import { crossfadeModal } from './modals.ts';
import type { SettingsApplyResult, SettingsContext, SettingsEntry } from './types.ts';

const TRANSITION_DESCRIPTIONS = {
	off: '곡이 끝나면 다음 곡으로 넘어가요',
	crossfade: '곡이 끝날 때 다음 곡과 겹쳐요',
	automix: '박자를 맞춰 자연스럽게 이어요'
} as const;

async function toggleSilenceSkip({ guildId, services }: SettingsContext): Promise<SettingsApplyResult> {
	const current = await guildMixer.getMixerSettings(services.guildService, guildId);
	const enabled = !current.silenceSkip;
	await guildMixer.setSilenceSkip(services.guildService, guildId, enabled);
	return applyMixerToPlayer(services, guildId, (player) => services.mixerService.setSilence(player, enabled));
}

export const audioActions = {
	selectTransition: {
		mode: 'audio',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			const mode = interaction.values[0];
			if (!isTransitionMode(mode)) return;
			const saved = await guildMixer.setTransitionMode(services.guildService, guildId, mode);
			return applyMixerToPlayer(services, guildId, (player) => services.mixerService.setAutomix(player, saved));
		},
		control: {
			screen: 'audio',
			row: 'transition',
			build: (guild) =>
				new StringSelectMenuBuilder()
					.setPlaceholder('곡 전환 방식을 골라요')
					.setMinValues(1)
					.setMaxValues(1)
					.addOptions(
						TRANSITION_MODES.map((value) => ({
							label: `곡 전환: ${TRANSITION_LABELS[value]}`,
							value,
							description: TRANSITION_DESCRIPTIONS[value],
							default: transitionMode(guild) === value
						}))
					)
		}
	},
	toggleGapless: { mode: 'audio', apply: toggleSilenceSkip, control: null },
	toggleSilenceSkip: {
		mode: 'audio',
		apply: toggleSilenceSkip,
		control: {
			screen: 'audio',
			row: 'toggles',
			build: (guild) => new ButtonBuilder().setLabel(guild.silenceSkip ? '무음 스킵 끄기' : '무음 스킵 켜기').setStyle(ButtonStyle.Secondary)
		}
	},
	toggleNormalization: {
		mode: 'audio',
		apply: async ({ guildId, services }) => {
			const current = await guildMixer.getMixerSettings(services.guildService, guildId);
			const enabled = !current.normalizationEnabled;
			await guildMixer.setNormalization(services.guildService, guildId, enabled);
			return applyMixerToPlayer(services, guildId, (player) => services.mixerService.setNormalization(player, enabled));
		},
		control: {
			screen: 'audio',
			row: 'toggles',
			build: (guild) =>
				new ButtonBuilder().setLabel(guild.normalizationEnabled ? '볼륨 정규화 끄기' : '볼륨 정규화 켜기').setStyle(ButtonStyle.Secondary)
		}
	},
	editCrossfade: {
		preDefer: async ({ interaction, guildId, services }) => {
			const current = await guildMixer.getMixerSettings(services.guildService, guildId);
			await interaction.showModal(crossfadeModal(current.crossfadeMs / 1000));
		},
		control: {
			screen: 'audio',
			row: 'toggles',
			when: (guild) => transitionMode(guild) === 'crossfade',
			build: () => new ButtonBuilder().setLabel('겹침 시간 수정').setEmoji(emoji('speech')).setStyle(ButtonStyle.Secondary)
		}
	},
	selectAnnounceMode: {
		mode: 'audio',
		apply: async ({ interaction, guildId, services }) => {
			if (!interaction.isStringSelectMenu()) return;
			await guildPlayback.setTtsAnnounceMode(services.guildService, guildId, guildPlayback.normalizeAnnounceMode(interaction.values[0]));
		},
		control: {
			screen: 'audio',
			row: 'announce',
			build: (guild) => {
				const current = guildPlayback.normalizeAnnounceMode(guild.ttsAnnounceMode);
				return new StringSelectMenuBuilder()
					.setPlaceholder('음성 안내 방식을 골라요')
					.setMinValues(1)
					.setMaxValues(1)
					.addOptions(
						(Object.keys(ANNOUNCE_MODE_LABELS) as Array<keyof typeof ANNOUNCE_MODE_LABELS>).map((value) => ({
							label: `음성 안내: ${ANNOUNCE_MODE_LABELS[value]}`,
							value,
							description: ANNOUNCE_MODE_DESCRIPTIONS[value].slice(0, 100),
							default: current === value
						}))
					);
			}
		}
	}
} satisfies Record<string, SettingsEntry>;
