import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ModalSubmitInteraction } from 'discord.js';
import { searchId } from '../customIds.ts';
import { requestPlay } from '../utils/playRequest.ts';
import { SONG_QUERY_FIELD } from '../views/search.ts';

export default class SongSearchFormHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.ModalSubmit });
	}

	public override parse(interaction: ModalSubmitInteraction) {
		return interaction.inCachedGuild() && searchId.decode(interaction.customId)?.action === 'form' ? this.some() : this.none();
	}

	public async run(interaction: ModalSubmitInteraction<'cached'>) {
		await requestPlay(interaction, { query: interaction.fields.getTextInputValue(SONG_QUERY_FIELD) });
	}
}
