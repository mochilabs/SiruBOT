import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { BoundedMap } from '@sirubot/utils/boundedMap';
import type { WeatherScope } from '@sirubot/utils/weather';
import { ApplicationIntegrationType, AutocompleteInteraction, ChatInputCommandInteraction, type SlashCommandStringOption } from 'discord.js';
import { clipChoiceName } from '../../lib/autocomplete.ts';
import { showWeather } from '../weatherCard.ts';

const RECENT_LOCATION_LIMIT = 20;

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'weather',
	description: 'Check current weather and forecasts.',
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
		const locationOption = (option: SlashCommandStringOption) =>
			option
				.setName('location')
				.setNameLocalizations({ ko: '위치' })
				.setDescription('Location name')
				.setDescriptionLocalizations({ ko: '날씨를 확인할 위치' })
				.setMaxLength(100)
				.setRequired(true)
				.setAutocomplete(true);

		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '날씨' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '현재 날씨와 예보를 확인해요.' })
				.addSubcommand((sub) =>
					sub
						.setName('now')
						.setNameLocalizations({ ko: '지금' })
						.setDescription('Get current weather')
						.setDescriptionLocalizations({ ko: '현재 날씨를 확인해요.' })
						.addStringOption(locationOption)
				)
				.addSubcommand((sub) =>
					sub
						.setName('today')
						.setNameLocalizations({ ko: '오늘' })
						.setDescription("Get today's forecast")
						.setDescriptionLocalizations({ ko: '오늘 예보를 확인해요.' })
						.addStringOption(locationOption)
				)
				.addSubcommand((sub) =>
					sub
						.setName('tomorrow')
						.setNameLocalizations({ ko: '내일' })
						.setDescription("Get tomorrow's forecast")
						.setDescriptionLocalizations({ ko: '내일 예보를 확인해요.' })
						.addStringOption(locationOption)
				)
				.addSubcommand((sub) =>
					sub
						.setName('week')
						.setNameLocalizations({ ko: '이번주' })
						.setDescription('Get this week forecast')
						.setDescriptionLocalizations({ ko: '이번 주 예보를 확인해요.' })
						.addStringOption(locationOption)
				);
		});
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
		const sub = interaction.options.getSubcommand();
		const location = interaction.options.getString('location', true);
		const scope: WeatherScope = sub === 'today' ? 'today' : sub === 'tomorrow' ? 'tomorrow' : sub === 'week' ? 'week' : 'now';

		await interaction.deferReply();

		await showWeather(interaction, location, scope);
		this.rememberLocation(interaction.channelId, location);
	}
}
