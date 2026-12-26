import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ModalSubmitInteraction } from 'discord.js';
import { mojiId } from '../customIds.ts';
import { submitEmojiMakerForm } from '../emojiMakerForm.ts';

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.ModalSubmit })
export class EmojiMakerFormHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		if (!interaction.inCachedGuild() || mojiId.decode(interaction.customId)?.action !== 'form') return this.none();
		return this.some();
	}

	public override run(interaction: ModalSubmitInteraction<'cached'>) {
		return submitEmojiMakerForm(interaction);
	}
}
