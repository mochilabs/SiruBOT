import { type ChatInputCommandInteraction, MessageFlags, type SlashCommandSubcommandBuilder } from 'discord.js';
import { showGiveawayList } from '../giveawayPanel.ts';

export const name = 'manage';
export const ko = '관리';
export const description = '나눔을 목록에서 골라 마감, 취소, 다시 뽑기를 하거나 새로 열어요.';
export const descriptionEn = 'Pick a giveaway from a list to end, cancel or reroll it, or start a new one.';
export const preconditions: string[] = ['ManageGuild'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showGiveawayList(interaction);
}
