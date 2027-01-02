import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ModalSubmitInteraction } from 'discord.js';
import { parseDiceFormula, type DiceRoll } from '../../application/dice.ts';
import { gameId } from '../customIds.ts';
import { rollOnDiceCard } from '../diceCard.ts';
import { DICE_FORMULA_FIELD, fromDiceFields } from '../views/dice.ts';

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.ModalSubmit })
export class GameFormsHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		const id = gameId.decode(interaction.customId);
		return id?.action === 'diceForm' ? this.some(fromDiceFields(id)) : this.none();
	}

	public override async run(interaction: ModalSubmitInteraction, shown: DiceRoll) {
		await rollOnDiceCard(interaction, shown, parseDiceFormula(interaction.fields.getTextInputValue(DICE_FORMULA_FIELD)));
	}
}
