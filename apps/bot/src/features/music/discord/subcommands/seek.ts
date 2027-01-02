import { container } from '@sapphire/framework';
import { ChatInputCommandInteraction, MessageFlags, type SlashCommandBuilder } from 'discord.js';
import { parseTimeToMs } from '../utils/timeParse.ts';
import * as view from '../views/seek.ts';
import { actorFromMember } from '../../application/actor.ts';

export const name = 'seek' as const;
export const description = '지금 곡의 원하는 시간으로 가요.';
export const descriptionEn = 'Jump to a specific time in the current track.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];
export const shortReply = true;

export const addOptions = (builder: SlashCommandBuilder) =>
	builder.addStringOption((option) =>
		option
			.setName('time')
			.setNameLocalizations({ ko: '시간' })
			.setDescription('Time to seek to (e.g. 1:30, 90, 0:45)')
			.setDescriptionLocalizations({ ko: '이동할 시간이에요. (예: 1:30, 90, 0:45)' })
			.setRequired(true)
	);

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const positionMs = parseTimeToMs(interaction.options.getString('time', true)) ?? Number.NaN;
	const { positionMs: seeked } = await container.music.seek(actorFromMember(interaction.member), positionMs);

	await interaction.reply({
		components: [view.seekSuccess({ position: seeked })],
		flags: [MessageFlags.IsComponentsV2]
	});
}
