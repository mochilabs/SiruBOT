import { UserError, container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { WeatherResult, WeatherScope } from '@sirubot/utils/weather';
import { AttachmentBuilder, MessageFlags, type RepliableInteraction } from 'discord.js';
import { fetchWeather, GatewayDomainError, type WeatherCardRequest } from '../services/dataApiClient.ts';
import { weatherView } from './views/weather.ts';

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

async function loadWeather(location: string, scope: WeatherScope): Promise<WeatherResult> {
	try {
		return await fetchWeather(location, scope);
	} catch (error) {
		if (!(error instanceof GatewayDomainError)) throw error;
		throw new UserError({ identifier: error.identifier, message: `${emoji('error')} ${error.message}`, context: { ephemeral: true } });
	}
}

/** defer를 마친 상호작용의 답장에 날씨 카드를 그려요. 조회에 실패하면 원래 화면은 그대로 둬요. */
export async function showWeather(interaction: RepliableInteraction, location: string, scope: WeatherScope): Promise<void> {
	const result = await loadWeather(location, scope);
	const png = await container.dataApi.renderWeatherCard(toCardRequest(result)).catch(() => null);
	const imageName = png ? `weather-${result.scope}.png` : null;
	await interaction.editReply({
		files: png && imageName ? [new AttachmentBuilder(png, { name: imageName })] : [],
		attachments: [],
		components: [weatherView(result, { userId: interaction.user.id, location, imageName })],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}
