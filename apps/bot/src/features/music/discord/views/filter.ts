import { filterId } from '../customIds.ts';
import { emoji, createContainer, type AppEmojiFallbackKey } from '@sirubot/utils';
import {
	BUILTIN_EQ_PRESETS,
	FILTER_TOGGLES,
	isFilterStateEmpty,
	isFlatEq,
	type FilterToggle,
	type PlayerFilterState,
	type UserEqPreset
} from '@sirubot/utils/audioFilters';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	SeparatorBuilder,
	SeparatorSpacingSize,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	type Message
} from 'discord.js';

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

export function describeFilterState(state: PlayerFilterState): string | null {
	const labels = [...state.toggles.map(toggleLabel), eqLabel(state)].filter((label): label is string => label !== null);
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
	containerComponent.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

	const toggleMenu = new StringSelectMenuBuilder()
		.setCustomId(filterId.encode('select'))
		.setPlaceholder('적용할 효과를 선택하세요')
		.setMinValues(0)
		.setMaxValues(FILTER_TOGGLES.length)
		.addOptions(
			FILTER_TOGGLES.map((toggle) => ({
				label: toggle.label,
				value: toggle.name,
				emoji: filterToggleEmoji(toggle.name),
				description: toggle.description,
				default: state.toggles.includes(toggle.name)
			}))
		);
	containerComponent.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(toggleMenu));

	const eqMenu = new StringSelectMenuBuilder()
		.setCustomId(filterId.encode('eq'))
		.setPlaceholder('이퀄라이저 프리셋을 선택하세요')
		.addOptions(
			BUILTIN_EQ_PRESETS.map((preset) => ({
				label: preset.label,
				value: preset.id,
				default: state.eqPreset?.kind === 'builtin' && !state.eqPreset.modified && state.eqPreset.id === preset.id
			}))
		);
	containerComponent.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(eqMenu));

	if (presetOwner && presetOwner.presets.length > 0) {
		const userEqMenu = new StringSelectMenuBuilder()
			.setCustomId(filterId.encode('userEq', { owner: presetOwner.userId }))
			.setPlaceholder('내 EQ 프리셋을 선택하세요')
			.addOptions(
				presetOwner.presets.map((preset) => ({
					label: preset.name.slice(0, 100),
					value: preset.id,
					default: state.eqPreset?.kind === 'user' && !state.eqPreset.modified && state.eqPreset.id === preset.id
				}))
			);
		containerComponent.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(userEqMenu));
	}

	const resetButton = new ButtonBuilder()
		.setCustomId(filterId.encode('reset'))
		.setLabel('필터 초기화')
		.setEmoji(emoji('repeat'))
		.setStyle(ButtonStyle.Danger)
		.setDisabled(isFilterStateEmpty(state));
	containerComponent.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(resetButton));

	return containerComponent;
}

export function filterApplied({ state }: { state: PlayerFilterState }) {
	const active = describeFilterState(state);
	const content = active ? `${emoji('spectrum')} 필터 적용: **${active}**` : `${emoji('repeat')} 모든 필터를 해제했어요.`;
	return createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
}
