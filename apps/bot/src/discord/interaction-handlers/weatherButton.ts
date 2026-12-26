import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { commandLabel } from '../../lib/commandMention.ts';
import { errorView } from '../../lib/errorView.ts';
import { openerOnlyMessage } from '../../lib/ownerOnlyFilter.ts';
import { weatherId } from '../customIds.ts';
import { decodeWeatherPlace } from '../views/weather.ts';
import { showWeather } from '../weatherCard.ts';

type ParsedId = NonNullable<ReturnType<typeof weatherId.decode>>;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class WeatherButtonHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		const id = weatherId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ButtonInteraction, id: ParsedId) {
		if (interaction.user.id !== id.userId) {
			await interaction.reply({
				components: [errorView(openerOnlyMessage(commandLabel('weather')))],
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
			});
			return;
		}
		await interaction.deferUpdate();
		await showWeather(interaction, decodeWeatherPlace(id.place), id.scope);
	}
}
