import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from 'discord.js';
import { openBotInfo } from '../help/botInfoScreen.ts';

export const name = 'server';
export const ko = '서버';
export const description = '현재 서버 정보를 보여줘요.';
export const descriptionEn = 'Show information about this server.';
export const preconditions: string[] = [];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await openBotInfo(interaction);
}
