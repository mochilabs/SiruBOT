import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { showGiveawayList } from '../../features/giveaway/index.ts';
import { openTtsDictionaryPanel, openTtsPanel, openTtsVoiceManagePanel } from '../../features/tts/index.ts';
import { assertCanManageGuild } from '../../lib/manageGuild.ts';
import { reopenId, type ReopenableScreen } from '../../lib/screenIds.ts';

const OPENERS: Record<ReopenableScreen, (interaction: ButtonInteraction<'cached'>) => Promise<void>> = {
	tts: (interaction) => openTtsPanel(interaction),
	'tts-dictionary': openTtsDictionaryPanel,
	'tts-voices': openTtsVoiceManagePanel,
	giveaway: async (interaction) => {
		assertCanManageGuild(interaction);
		await showGiveawayList(interaction);
	}
};

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class ReopenScreenHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const id = reopenId.decode(interaction.customId);
		return id ? this.some(id.screen) : this.none();
	}

	public override async run(interaction: ButtonInteraction<'cached'>, screen: ReopenableScreen) {
		await interaction.deferUpdate();
		await OPENERS[screen](interaction);
	}
}
