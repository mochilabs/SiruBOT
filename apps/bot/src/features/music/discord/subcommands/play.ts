import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { AutocompleteInteraction, ChatInputCommandInteraction, type SlashCommandOptionsOnlyBuilder, SlashCommandSubcommandBuilder } from 'discord.js';
import { respondPlayQuery } from '../utils/autocomplete.ts';
import { requestPlay } from '../utils/playRequest.ts';

export const name = 'play';
export const ko = COMMAND_NAMES.play;
export const description = '노래 제목이나 링크로 바로 재생해요.';
export const descriptionEn = 'Play a track in your voice channel.';
/** 막힌 이유와 다시 시도 버튼을 함께 보여주려고 `requestPlay`가 직접 확인해요. */
export const preconditions: string[] = [];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	const named = sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
	withOptions(named);
	return named;
}

export function withOptions<T extends SlashCommandSubcommandBuilder | SlashCommandOptionsOnlyBuilder>(builder: T): void {
	builder.addStringOption((option) =>
		option
			.setName('query')
			.setNameLocalizations({ ko: '검색어' })
			.setDescription('Enter the title or URL of the song you want to play.')
			.setDescriptionLocalizations({ ko: '재생할 노래의 제목이나 주소를 입력해 주세요.' })
			.setAutocomplete(true)
			.setRequired(true)
	);
	builder.addStringOption((option) =>
		option
			.setName('position')
			.setNameLocalizations({ ko: '위치' })
			.setDescription('Where to put the song in the queue.')
			.setDescriptionLocalizations({ ko: '대기열 어디에 넣을지 골라 주세요.' })
			.addChoices(
				{ name: 'end', name_localizations: { ko: '맨 뒤' }, value: 'end' },
				{ name: 'next', name_localizations: { ko: '바로 다음' }, value: 'next' }
			)
	);
}

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
	await respondPlayQuery(interaction, 'play');
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const placement = interaction.options.getString('position') === 'next' ? 'next' : undefined;
	await requestPlay(interaction, { query: interaction.options.getString('query', true), placement });
}
