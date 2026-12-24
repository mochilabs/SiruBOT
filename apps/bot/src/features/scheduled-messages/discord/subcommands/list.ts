import { type ChatInputCommandInteraction, MessageFlags, type SlashCommandSubcommandBuilder } from 'discord.js';
import { showAnnounceList } from '../announcePanel.ts';

export const name = 'list';
export const ko = '목록';
export const description = '예약 공지를 보고, 지우거나 새로 예약해요.';
export const descriptionEn = 'List the scheduled messages of this server, delete one or add a new one.';
export const preconditions: string[] = ['ManageGuild'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showAnnounceList(interaction);
}
