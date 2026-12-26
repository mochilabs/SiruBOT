import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from 'discord.js';
import { openBotInfo } from '../help/botInfoScreen.ts';

export const name = 'bot';
export const ko = '봇';
export const description = '봇 정보와 통계를 보여줘요.';
export const descriptionEn = 'Show bot information and stats.';
export const preconditions: string[] = [];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await openBotInfo(interaction);
}
