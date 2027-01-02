import { container } from '@sapphire/framework';
import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { previousReplayed } from '../views/previous.ts';
import { actorFromMember } from '../../application/actor.ts';

export const name = 'previous' as const;
export const description = '바로 전에 들은 곡을 다시 틀어요.';
export const descriptionEn = 'Play the previous track again.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'DJOrAlone'];
export const shortReply = true;

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await interaction.deferReply();
	const { track } = await container.music.previous(actorFromMember(interaction.member));

	await interaction.editReply({
		components: [previousReplayed(track.info.title ?? '알 수 없는 곡')],
		flags: [MessageFlags.IsComponentsV2]
	});
}
