import { container } from '@sapphire/framework';
import { ChatInputCommandInteraction, MessageFlags, SlashCommandSubcommandBuilder } from 'discord.js';
import { commandLabel } from '../../../../lib/commandMention.ts';
import * as view from '../views/pause.ts';
import { actorFromMember } from '../../application/actor.ts';

export const name = 'pause';
export const ko = '일시정지';
export const description = `현재 곡을 일시정지해요. 다시 들으려면 ${commandLabel('music', '을/를')} 사용해 주세요.`;
export const descriptionEn = 'Pause the current track.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await interaction.deferReply();
	await container.music.pause(actorFromMember(interaction.member));
	await interaction.editReply({ components: [view.paused()], flags: [MessageFlags.IsComponentsV2] });
}
