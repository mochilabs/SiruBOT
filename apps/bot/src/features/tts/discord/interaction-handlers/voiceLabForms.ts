import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ModalSubmitInteraction } from 'discord.js';
import { voiceLabId } from '../customIds.ts';
import { renameLabVoice, saveLabVoice, submitNewVoice, type LabSubmit } from '../voiceLabScreens.ts';

type Run = (interaction: LabSubmit) => Promise<void>;

function resolveRun(customId: string): Run | null {
	const id = voiceLabId.decode(customId);
	switch (id?.action) {
		case 'form':
			return submitNewVoice;
		case 'nameForm':
			return (interaction) => saveLabVoice(interaction, id.designId, id.candidate);
		case 'renameForm':
			return (interaction) => renameLabVoice(interaction, id.voiceKey);
		default:
			return null;
	}
}

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.ModalSubmit })
export class VoiceLabFormsHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const run = resolveRun(interaction.customId);
		return run ? this.some(run) : this.none();
	}

	public override async run(interaction: LabSubmit, run: Run) {
		await this.container.screenTurns.run(interaction, () => run(interaction));
	}
}
