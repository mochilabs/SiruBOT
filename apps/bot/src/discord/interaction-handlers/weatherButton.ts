import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { errorView } from '../../lib/errorView.ts';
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
				components: [errorView(`${emoji('error')} 이 화면은 연 사람만 누를 수 있어요. \`/날씨\`로 직접 열어 주세요.`)],
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
			});
			return;
		}
		await interaction.deferUpdate();
		await showWeather(interaction, decodeWeatherPlace(id.place), id.scope);
	}
}
