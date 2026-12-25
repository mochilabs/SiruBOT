import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { BoundedMap } from '@sirubot/utils/boundedMap';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, AutocompleteInteraction, ChatInputCommandInteraction } from 'discord.js';
import { clipChoiceName } from '../../lib/autocomplete.ts';
import { showWeather } from '../weatherCard.ts';

const RECENT_LOCATION_LIMIT = 20;

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'weather',
	description: 'Show current weather and forecast tabs.',
	fullCategory: ['일반']
})
export class WeatherCommand extends Command {
	private readonly recentLocations = new BoundedMap<string, string[]>(500);

	private rememberLocation(channelId: string, location: string): void {
		const key = location.trim();
		if (!key) return;
		const previous = this.recentLocations.get(channelId) ?? [];
		const next = [key, ...previous.filter((entry) => entry !== key)].slice(0, RECENT_LOCATION_LIMIT);
		this.recentLocations.set(channelId, next);
	}

	private suggestLocations(channelId: string, typed: string): string[] {
		const needle = typed.trim().toLowerCase();
		const recent = this.recentLocations.get(channelId) ?? [];
		return recent.filter((entry) => entry.toLowerCase().includes(needle)).slice(0, 25);
	}

	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.weather })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '지금 날씨와 오늘, 내일, 이번 주 예보를 보여줘요.' })
				.addStringOption((option) =>
					option
						.setName('location')
						.setNameLocalizations({ ko: '위치' })
						.setDescription('Location name')
						.setDescriptionLocalizations({ ko: '날씨를 확인할 위치' })
						.setMaxLength(100)
						.setRequired(true)
						.setAutocomplete(true)
				)
		);
	}

	public override async autocompleteRun(interaction: AutocompleteInteraction) {
		const typed = interaction.options.getFocused();
		await interaction.respond(
			this.suggestLocations(interaction.channelId, typed).map((location) => ({
				name: clipChoiceName(location),
				value: location
			}))
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const location = interaction.options.getString('location', true);
		await interaction.deferReply();
		await showWeather(interaction, location, 'now');
		this.rememberLocation(interaction.channelId, location);
	}
}
