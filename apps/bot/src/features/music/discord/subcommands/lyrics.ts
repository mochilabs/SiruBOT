import { ChatInputCommandInteraction, type SlashCommandBuilder } from 'discord.js';
import { openLyrics } from '../managers/lyricsSession.ts';

export const name = 'lyrics' as const;
export const description = '지금 곡이나 찾는 곡의 가사를 보여줘요.';
export const descriptionEn = 'Search the lyrics of a song.';
export const preconditions: string[] = [];

export const addOptions = (builder: SlashCommandBuilder) =>
	builder.addStringOption((option) =>
		option
			.setName('query')
			.setDescription('Song title to search lyrics for (leave empty for current track)')
			.setNameLocalizations({ ko: '검색어' })
			.setDescriptionLocalizations({ ko: '가사를 찾을 곡 제목이에요. 비우면 지금 곡을 찾아요.' })
	);

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await interaction.deferReply();
	await openLyrics(interaction, interaction.options.getString('query'));
}
