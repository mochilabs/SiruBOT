import { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from 'discord.js';
import { openLyrics } from '../managers/lyricsSession.ts';

export const name = 'lyrics';
export const ko = '가사';
export const description = '가사를 검색해요.';
export const descriptionEn = 'Search the lyrics of a song.';
export const preconditions = [];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub
		.setName(name)
		.setNameLocalizations({ ko })
		.setDescription(descriptionEn)
		.setDescriptionLocalizations({ ko: '현재 재생 중인 곡 또는 검색한 곡의 가사를 보여줘요.' })
		.addStringOption((option) =>
			option
				.setName('query')
				.setDescription('Song title to search lyrics for (leave empty for current track)')
				.setNameLocalizations({ ko: '검색어' })
				.setDescriptionLocalizations({ ko: '가사를 검색할 곡 제목 (비우면 현재 재생곡)' })
				.setRequired(false)
		);
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await interaction.deferReply();
	await openLyrics(interaction, interaction.options.getString('query'));
}
