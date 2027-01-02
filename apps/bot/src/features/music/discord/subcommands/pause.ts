import { container } from '@sapphire/framework';
import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import * as view from '../views/pause.ts';
import { actorFromMember } from '../../application/actor.ts';

export const name = 'pause' as const;
export const description = '곡을 잠깐 멈춰요. 한 번 더 쓰면 이어서 틀어요.';
export const descriptionEn = 'Pause the current track, or resume it if it is paused.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];
export const shortReply = true;

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await interaction.deferReply();
	const actor = actorFromMember(interaction.member);
	const resuming = container.audio.getPlayer(interaction.guildId)?.paused ?? false;
	if (resuming) await container.music.resume(actor);
	else await container.music.pause(actor);
	await interaction.editReply({ components: [resuming ? view.resumed() : view.paused()], flags: [MessageFlags.IsComponentsV2] });
}
