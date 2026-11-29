import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { BUILTIN_EQ_PRESETS, FILTER_TOGGLES, isFilterToggle } from '@sirubot/utils/audioFilters';
import { ChatInputCommandInteraction, MessageFlags, SlashCommandSubcommandBuilder } from 'discord.js';
import { actorFromMember } from '../../application/actor.ts';
import * as view from '../views/filter.ts';

export const name = 'filter';
export const ko = '필터';
export const description = '효과나 이퀄라이저를 적용하거나 해제해요. 비워 두면 선택 화면을 열어요.';
export const descriptionEn = 'Apply or clear an audio effect or equalizer preset.';
export const preconditions = ['TextChannelAllowed', 'NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub
		.setName(name)
		.setNameLocalizations({ ko })
		.setDescription(descriptionEn)
		.setDescriptionLocalizations({ ko: description })
		.addStringOption((option) =>
			option
				.setName('preset')
				.setNameLocalizations({ ko: '프리셋' })
				.setDescription('Select an effect to toggle.')
				.setDescriptionLocalizations({ ko: '켜거나 끌 효과를 선택해요.' })
				.addChoices(
					...FILTER_TOGGLES.map((toggle) => {
						const label = `${view.filterToggleEmoji(toggle.name)} ${toggle.label}`;
						return { name: label, name_localizations: { ko: label }, value: toggle.name };
					}),
					{ name: `${emoji('repeat')} 초기화`, name_localizations: { ko: `${emoji('repeat')} 초기화` }, value: 'reset' }
				)
		)
		.addStringOption((option) =>
			option
				.setName('equalizer')
				.setNameLocalizations({ ko: '이퀄라이저' })
				.setDescription('Select an equalizer preset.')
				.setDescriptionLocalizations({ ko: '적용할 이퀄라이저 프리셋을 선택해요.' })
				.addChoices(
					...BUILTIN_EQ_PRESETS.map((preset) => ({ name: preset.label, name_localizations: { ko: preset.label }, value: preset.id }))
				)
		);
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const filters = container.filters;
	const preset = interaction.options.getString('preset');
	const equalizer = interaction.options.getString('equalizer');

	if (!preset && !equalizer) {
		const state = filters.getState(interaction.guildId);
		if (!state) return;
		await interaction.reply({
			components: [
				view.filterView({
					state,
					presetOwner: { userId: interaction.user.id, presets: await filters.listUserEqPresets(interaction.user.id) }
				})
			],
			flags: [MessageFlags.IsComponentsV2]
		});
		return;
	}

	const actor = actorFromMember(interaction.member);
	let state = preset === 'reset' ? await filters.reset(actor) : null;
	if (preset && isFilterToggle(preset)) state = (await filters.toggle(actor, preset)).state;
	if (equalizer) state = await filters.applyBuiltinEqPreset(actor, equalizer);
	if (!state) return;

	await interaction.reply({ components: [view.filterApplied({ state })], flags: [MessageFlags.IsComponentsV2] });
}
