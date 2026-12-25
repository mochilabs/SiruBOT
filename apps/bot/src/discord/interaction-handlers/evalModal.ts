import { evalResultView } from '../views/developer.ts';
import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { inspect } from 'node:util';
import { evalId } from '../customIds.ts';
import { assertBotOwner } from '../../lib/owners.ts';

@ApplyOptions<InteractionHandler.Options>({
	interactionHandlerType: InteractionHandlerTypes.ModalSubmit
})
export class EvalModalHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		if (evalId.decode(interaction.customId)?.action !== 'modal') return this.none();
		return this.some();
	}

	public override async run(interaction: ModalSubmitInteraction) {
		assertBotOwner(interaction);

		const code = interaction.fields.getTextInputValue(evalId.encode('code'));
		// 개발자 메뉴에서 열었으면 그 화면을 결과로 바꾸고, /실행으로 열었으면 새로 답해요.
		if (interaction.isFromMessage()) await interaction.deferUpdate();
		else await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		let result: string;
		let success = true;

		try {
			// eslint-disable-next-line no-eval
			let evaled = await eval(code);
			if (typeof evaled !== 'string') {
				evaled = inspect(evaled, { depth: 2 });
			}
			result = evaled;
		} catch (error) {
			success = false;
			result = error instanceof Error ? (error.stack ?? error.message) : String(error);
		}

		await interaction.editReply({
			components: [evalResultView(code, result, success)],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
	}
}
