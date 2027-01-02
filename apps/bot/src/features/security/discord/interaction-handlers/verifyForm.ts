import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ModalSubmitInteraction } from 'discord.js';
import { VERIFY_ANSWER_FIELD, verifyId } from '../customIds.ts';
import { verifyScreenPayload } from '../views/securityMessages.ts';

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.ModalSubmit })
export class VerifyFormHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		return verifyId.decode(interaction.customId)?.action === 'form' && interaction.inCachedGuild() ? this.some() : this.none();
	}

	public override async run(interaction: ModalSubmitInteraction<'cached'>) {
		await interaction.deferUpdate();
		const { verificationService, securityService } = this.container;
		const { guildId, member } = interaction;
		const text = interaction.fields.getTextInputValue(VERIFY_ANSWER_FIELD);
		const screen = await verificationService.answer(guildId, { id: member.id, name: member.displayName }, text);
		await interaction.editReply(verifyScreenPayload(screen, await securityService.getSettings(guildId)));
	}
}
