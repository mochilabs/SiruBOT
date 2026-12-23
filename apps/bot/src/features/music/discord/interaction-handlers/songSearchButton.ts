import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { searchId } from '../customIds.ts';
import { songSearchModal } from '../views/search.ts';

export default class SongSearchButtonHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.Button });
	}

	public override parse(interaction: ButtonInteraction) {
		return interaction.inCachedGuild() && searchId.decode(interaction.customId)?.action === 'open' ? this.some() : this.none();
	}

	public async run(interaction: ButtonInteraction<'cached'>) {
		await interaction.showModal(songSearchModal());
	}
}
