import { container } from '@sapphire/framework';
import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { filterView } from '../views/filter.ts';

export const name = 'filter' as const;
export const description = '효과와 이퀄라이저를 고르는 화면을 열어요.';
export const descriptionEn = 'Pick audio effects and an equalizer preset.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const { filters } = container;
	const state = filters.getState(interaction.guildId);
	if (!state) return;
	const userId = interaction.user.id;
	await interaction.reply({
		components: [filterView({ state, presetOwner: { userId, presets: await filters.listUserEqPresets(userId) } })],
		flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
	});
}
