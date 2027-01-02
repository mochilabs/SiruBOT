import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction, StringSelectMenuInteraction } from 'discord.js';
import { fortuneId } from '../customIds.ts';
import { openFortune, sharedFortune, showFortune } from '../fortunePanel.ts';

type ScreenInteraction = ButtonInteraction | StringSelectMenuInteraction;
type ParsedId = NonNullable<ReturnType<typeof fortuneId.decode>>;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class FortuneScreensHandler extends InteractionHandler {
	public override parse(interaction: ScreenInteraction) {
		const id = fortuneId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ScreenInteraction, id: ParsedId) {
		if (id.action === 'open') return openFortune(interaction);
		const { screenTurns } = this.container;
		if (id.action === 'pick') {
			return screenTurns.run(interaction, async () => {
				await interaction.deferUpdate();
				await showFortune(interaction, (interaction as StringSelectMenuInteraction).values[0]);
			});
		}
		await interaction.deferUpdate();
		await screenTurns.shareOnce(interaction, async () => interaction.followUp(await sharedFortune(interaction.user.id, id.pick)));
	}
}
