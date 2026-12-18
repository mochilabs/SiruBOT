import { container } from '@sapphire/framework';
import type { AutocompleteInteraction } from 'discord.js';
import { CHOICE_LIMIT, clipChoiceName } from '../../../lib/autocomplete.ts';

export async function respondRolePanelNames(interaction: AutocompleteInteraction): Promise<void> {
	if (!interaction.inCachedGuild()) return interaction.respond([]);

	const typed = interaction.options.getFocused().trim().toLowerCase();
	const panels = await container.rolePanelService.getPanels(interaction.guildId).catch(() => []);

	await interaction.respond(
		panels
			.filter((panel) => panel.name.toLowerCase().includes(typed))
			.slice(0, CHOICE_LIMIT)
			.map((panel) => ({
				name: clipChoiceName(panel.name),
				value: panel.id
			}))
	);
}
