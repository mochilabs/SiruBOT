import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { StringSelectMenuInteraction } from 'discord.js';
import { panelId } from '../customIds.ts';
import { playRecent } from '../utils/panelIdleActions.ts';

export default class PanelIdleSelectHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.SelectMenu });
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		return interaction.inCachedGuild() && panelId.decode(interaction.customId)?.action === 'recent' ? this.some() : this.none();
	}

	public async run(interaction: StringSelectMenuInteraction<'cached'>) {
		await playRecent(interaction, interaction.values);
	}
}
