import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { BoundedMap } from '@sirubot/utils/boundedMap';
import type { WeatherResult, WeatherScope } from '@sirubot/utils/weather';
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	AttachmentBuilder,
	AutocompleteInteraction,
	ButtonBuilder,
	ButtonStyle,
	ChatInputCommandInteraction,
	MessageFlags,
	type ButtonInteraction,
	type SlashCommandStringOption
} from 'discord.js';
import { clipChoiceName } from '../../lib/autocomplete.ts';
import { createComponentSession } from '../../lib/componentSession.ts';
import { fetchWeather, GatewayDomainError, type DataApiClient, type WeatherCardRequest } from '../../services/dataApiClient.ts';
import { weatherId } from '../customIds.ts';
import { buildWeatherAltText, weatherImageView, weatherTextView } from '../views/weather.ts';

const RECENT_LOCATION_LIMIT = 20;
const WEATHER_SCOPES: Array<{ scope: WeatherScope; label: string }> = [
	{ scope: 'now', label: '지금' },
	{ scope: 'today', label: '오늘' },
	{ scope: 'tomorrow', label: '내일' },
	{ scope: 'week', label: '이번주' }
];

function weatherControlsRow(activeScope: WeatherScope): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		...WEATHER_SCOPES.map(({ scope, label }) =>
			new ButtonBuilder()
				.setCustomId(weatherId.encode('scope', { scope }))
				.setLabel(label)
				.setStyle(scope === activeScope ? ButtonStyle.Primary : ButtonStyle.Secondary)
		),
		new ButtonBuilder().setCustomId(weatherId.encode('refresh')).setLabel('새로고침').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
	);
}

function toCardRequest(result: WeatherResult): WeatherCardRequest {
	return {
		scope: result.scope,
		locationLabel: [result.localityName, result.country].filter(Boolean).join(', ') || result.query,
		observedAt: result.observedAt,
		weatherCode: result.weatherCode,
		weatherText: result.weatherTextKo,
		isDay: result.isDay,
		temperatureC: result.temperatureC,
		feelsLikeC: result.feelsLikeC,
		humidityPercent: result.humidityPercent,
		windSpeedKmh: result.windSpeedKmh,
		cloudCoverPercent: result.cloudCoverPercent,
		precipitationMm: result.precipitationMm,
		airQuality: result.airQuality,
		daily: result.daily.map((day) => ({
			date: day.date,
			weatherCode: day.weatherCode,
			weatherText: day.weatherTextKo,
			tempMin: day.tempMin,
			tempMax: day.tempMax,
			precipitationProbabilityMaxPct: day.precipitationProbabilityMaxPct,
			precipitationSumMm: day.precipitationSumMm,
			windSpeedMaxKmh: day.windSpeedMaxKmh
		}))
	};
}

async function buildImageReply(dataApi: DataApiClient, result: WeatherResult) {
	const png = await dataApi.renderWeatherCard(toCardRequest(result)).catch(() => null);
	if (!png) return null;
	const filename = `weather-${result.scope}.png`;
	const container = weatherImageView(filename, buildWeatherAltText(result));
	return { files: [new AttachmentBuilder(png, { name: filename })], container };
}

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

		let result: WeatherResult;
		try {
			result = await fetchWeather(location, scope);
		} catch (error) {
			if (error instanceof GatewayDomainError) {
				throw new UserError({
					identifier: error.identifier,
					message: `${emoji('error')} ${error.message}`,
					context: { ephemeral: true }
				});
			}
			throw error;
		}

		this.rememberLocation(interaction.channelId, location);

		const renderPayload = async (nextScope: WeatherScope, res: WeatherResult, withControls: boolean) => {
			const image = await buildImageReply(this.container.dataApi, res);
			const container = image ? image.container : weatherTextView(res);
			if (withControls) container.addActionRowComponents(weatherControlsRow(nextScope));
			return {
				files: image ? image.files : [],
				attachments: [] as const,
				components: [container],
				flags: [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[]
			};
		};

		let currentScope: WeatherScope = scope;
		let lastResult: WeatherResult = result;
		const message = await interaction.editReply(await renderPayload(currentScope, lastResult, true));

		createComponentSession<ButtonInteraction>(message, {
			owner: { userId: interaction.user.id },
			time: 5 * 60_000,
			idle: 2 * 60_000,
			onCollect: async (component) => {
				await component.deferUpdate();
				const picked = weatherId.decode(component.customId);
				const nextScope: WeatherScope = picked?.action === 'scope' ? picked.scope : currentScope;
				try {
					lastResult = await fetchWeather(location, nextScope);
					currentScope = nextScope;
					await interaction.editReply(await renderPayload(currentScope, lastResult, true));
				} catch {
					// Keep the last rendered card on transient refresh errors.
				}
			},
			onTimeout: async () => {
				await interaction.editReply(await renderPayload(currentScope, lastResult, false)).catch(() => undefined);
			},
			logger: this.container.logger
		});
	}
}
