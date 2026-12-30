import { filterId, spatialId } from '../customIds.ts';
import { addSeparator, createContainer, emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import {
	BOT_FILTER_TOGGLES,
	BUILTIN_EQ_PRESETS,
	FILTER_TOGGLES,
	isFilterStateEmpty,
	isFlatEq,
	SPATIAL_SOUNDS,
	type FilterToggle,
	type PlayerFilterState,
	type UserEqPreset
} from '@sirubot/utils/audioFilters';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, TextDisplayBuilder, type Message } from 'discord.js';

const TOGGLE_EMOJI: Record<FilterToggle, AppEmojiFallbackKey> = {
	nightcore: 'flash',
	vaporwave: 'wave',
	'8d': 'headphone',
	karaoke: 'mic'
};

export const filterToggleEmoji = (toggle: FilterToggle) => emoji(TOGGLE_EMOJI[toggle]);

const toggleLabel = (name: FilterToggle): string => {
	const toggle = FILTER_TOGGLES.find((entry) => entry.name === name);
	return `${filterToggleEmoji(name)} ${toggle?.label ?? name}`;
};

function eqLabel(state: PlayerFilterState): string | null {
	if (state.eqPreset) return `${emoji('spectrum')} EQ ${state.eqPreset.name}${state.eqPreset.modified ? '(수정됨)' : ''}`;
	return isFlatEq(state.eq) ? null : `${emoji('spectrum')} EQ 사용자 지정`;
}

function spatialLabel({ spatial }: PlayerFilterState): string | null {
	if (!spatial?.enabled) return null;
	return `${emoji('headphone')} 공간 음향 ${SPATIAL_SOUNDS.find((sound) => sound.id === spatial.sound)?.label}`;
}

export function describeFilterState(state: PlayerFilterState): string | null {
	const labels = [...state.toggles.map(toggleLabel), eqLabel(state), spatialLabel(state)].filter((label): label is string => label !== null);
	return labels.length > 0 ? labels.join(', ') : null;
}

export interface FilterPresetOwner {
	userId: string;
	presets: readonly UserEqPreset[];
}

// The /filter reply carries its invoker's personal presets, so re-renders keep that owner rather than the clicker.
export function filterPresetOwnerId(message: Pick<Message, 'interactionMetadata'>): string | null {
	return message.interactionMetadata?.user.id ?? null;
}

export function filterView({ state, presetOwner }: { state: PlayerFilterState; presetOwner?: FilterPresetOwner }) {
	const containerComponent = createContainer();

	const active = describeFilterState(state);
	containerComponent.addTextDisplayComponents(
		new TextDisplayBuilder().setContent(
			[`### ${emoji('spectrum')} 오디오 필터`, active ? `현재 적용 중: **${active}**` : '현재 적용 중인 필터가 없어요.'].join('\n')
		)
	);
	addSeparator(containerComponent);

	const toggleMenu = new StringSelectMenuBuilder()
		.setCustomId(filterId.encode('select'))
		.setPlaceholder('효과를 골라요')
		.setMinValues(0)
		.setMaxValues(BOT_FILTER_TOGGLES.length)
		.addOptions(
			BOT_FILTER_TOGGLES.map((toggle) => ({
				label: toggle.label,
				value: toggle.name,
				emoji: filterToggleEmoji(toggle.name),
				description: toggle.description,
				default: state.toggles.includes(toggle.name)
			}))
		);
	containerComponent.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(toggleMenu));

	const userPresets = presetOwner?.presets ?? [];
	const isSelected = (kind: 'builtin' | 'user', id: string) =>
		state.eqPreset?.kind === kind && !state.eqPreset.modified && state.eqPreset.id === id;
	const eqMenu = new StringSelectMenuBuilder()
		.setCustomId(presetOwner && userPresets.length > 0 ? filterId.encode('userEq', { owner: presetOwner.userId }) : filterId.encode('eq'))
		.setPlaceholder('이퀄라이저를 골라요')
		.addOptions([
			...BUILTIN_EQ_PRESETS.map((preset) => ({ label: preset.label, value: preset.id, default: isSelected('builtin', preset.id) })),
			...userPresets.map((preset) => ({
				label: preset.name.slice(0, 100),
				value: preset.id,
				emoji: emoji('headphone'),
				default: isSelected('user', preset.id)
			}))
		]);
	containerComponent.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(eqMenu));

	const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setCustomId(spatialId.encode('open')).setLabel('공간 음향').setEmoji(emoji('headphone')).setStyle(ButtonStyle.Secondary)
	);
	if (!isFilterStateEmpty(state)) {
		buttons.addComponents(
			new ButtonBuilder()
				.setCustomId(filterId.encode('reset'))
				.setLabel('필터 초기화')
				.setEmoji(emoji('repeat'))
				.setStyle(ButtonStyle.Secondary)
		);
	}
	containerComponent.addActionRowComponents(buttons);

	return containerComponent;
}
