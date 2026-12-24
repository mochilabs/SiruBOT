import { MessageFlags, type RepliableInteraction } from 'discord.js';
import { renderSettings } from './settings/render.ts';

export async function openSettingsPanel(interaction: RepliableInteraction<'cached'>): Promise<void> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	await renderSettings(interaction, 'main');
}
