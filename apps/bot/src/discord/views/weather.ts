import { createContainer, emoji } from '@sirubot/utils';
import type { DailyForecastDay, WeatherResult, WeatherScope } from '@sirubot/utils/weather';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown } from 'discord.js';
import { weatherId, weatherPlaceField } from '../customIds.ts';

const SCOPE_LABELS: Record<WeatherScope, string> = { now: '지금', today: '오늘', tomorrow: '내일', week: '이번 주' };
const SCOPES = Object.keys(SCOPE_LABELS) as WeatherScope[];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const joined = (parts: Array<string | null>) => parts.filter(Boolean).join(', ');

function formatTempRange({ tempMin, tempMax }: Pick<DailyForecastDay, 'tempMin' | 'tempMax'>): string {
	if (tempMin != null && tempMax != null) return `${Math.round(tempMin)}~${Math.round(tempMax)}°`;
	if (tempMax != null) return `최고 ${Math.round(tempMax)}°`;
	if (tempMin != null) return `최저 ${Math.round(tempMin)}°`;
	return '온도 정보 없음';
}

const rainChance = (day: DailyForecastDay) =>
	day.precipitationProbabilityMaxPct != null ? `강수확률 ${Math.round(day.precipitationProbabilityMaxPct)}%` : null;

export function weatherSummary(result: WeatherResult): string {
	const label = SCOPE_LABELS[result.scope];
	if (result.scope === 'now') {
		return joined([
			result.temperatureC != null ? `${label} ${Math.round(result.temperatureC)}°` : label,
			result.weatherTextKo,
			result.feelsLikeC != null ? `체감 ${Math.round(result.feelsLikeC)}°` : null
		]);
	}
	const [day] = result.daily;
	if (!day) return '예보 정보를 가져올 수 없어요.';
	if (result.scope === 'week') {
		const lows = result.daily.flatMap(({ tempMin }) => tempMin ?? []);
		const highs = result.daily.flatMap(({ tempMax }) => tempMax ?? []);
		const range = { tempMin: lows.length > 0 ? Math.min(...lows) : null, tempMax: highs.length > 0 ? Math.max(...highs) : null };
		return `${label} ${formatTempRange(range)}`;
	}
	return joined([`${label} ${formatTempRange(day)}`, day.weatherTextKo, rainChance(day)]);
}

function nowDetails(result: WeatherResult): string[] {
	const air = result.airQuality;
	return [
		joined([
			result.humidityPercent != null ? `습도 ${Math.round(result.humidityPercent)}%` : null,
			result.windSpeedKmh != null ? `풍속 ${result.windSpeedKmh.toFixed(1)}km/h` : null,
			result.cloudCoverPercent != null ? `구름 ${Math.round(result.cloudCoverPercent)}%` : null,
			result.precipitationMm ? `강수량 ${result.precipitationMm}mm` : null
		]),
		joined([
			air?.pm10 != null ? `미세먼지 ${air.pm10GradeKo} (${Math.round(air.pm10)}µg/m³)` : null,
			air?.pm25 != null ? `초미세먼지 ${air.pm25GradeKo} (${Math.round(air.pm25)}µg/m³)` : null
		])
	].filter(Boolean);
}

function weekLine(day: DailyForecastDay): string {
	const date = new Date(`${day.date}T00:00:00Z`);
	const when = Number.isNaN(date.getTime()) ? day.date : `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${WEEKDAYS[date.getUTCDay()]})`;
	return `- ${joined([when, formatTempRange(day), day.weatherTextKo, rainChance(day)])}`;
}

function weatherDetails(result: WeatherResult): string[] {
	if (result.scope === 'now') return nowDetails(result);
	if (result.scope === 'week') return result.daily.map(weekLine);
	const [day] = result.daily;
	if (!day) return [];
	return [
		joined([
			day.precipitationSumMm ? `강수량 ${day.precipitationSumMm}mm` : null,
			day.windSpeedMaxKmh != null ? `최대 풍속 ${day.windSpeedMaxKmh.toFixed(1)}km/h` : null
		])
	].filter(Boolean);
}

const encodePlace = (place: string) => Buffer.from(place, 'utf8').toString('base64url');
export const decodeWeatherPlace = (token: string) => Buffer.from(token, 'base64url').toString('utf8');

/** 아주 긴 위치는 customId에 담기지 않아서, 같은 곳을 가리키는 더 짧은 이름을 대신 써요. */
function placeToken(location: string, result: WeatherResult): string | null {
	const tokens = [location.trim(), result.query, result.localityName].map(encodePlace);
	return tokens.find((token) => weatherPlaceField.decode(token) !== null) ?? null;
}

function scopeRow(activeScope: WeatherScope, userId: string, place: string) {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		SCOPES.map((scope) =>
			new ButtonBuilder()
				.setCustomId(weatherId.encode('day', { scope, userId, place }))
				.setLabel(SCOPE_LABELS[scope])
				.setStyle(scope === activeScope ? ButtonStyle.Primary : ButtonStyle.Secondary)
		)
	);
}

export interface WeatherViewOptions {
	userId: string;
	location: string;
	imageName: string | null;
}

export function weatherView(result: WeatherResult, { userId, location, imageName }: WeatherViewOptions) {
	const summary = weatherSummary(result);
	const details = weatherDetails(result);
	const lines = [`### ${emoji('sun_cloud')} ${escapeMarkdown(result.localityName)} 날씨`, summary];
	if (!imageName) {
		const place = escapeMarkdown(joined([result.localityName, result.country]));
		lines.push(...details, `-# ${joined([place, result.observedAt ? `${result.observedAt} 기준` : null])}`);
	}
	const view = createContainer().addTextDisplayComponents((text) => text.setContent(lines.join('\n')));
	if (imageName) {
		const altText = [summary, ...details].join('\n').slice(0, 1000);
		view.addMediaGalleryComponents((gallery) => gallery.addItems((item) => item.setURL(`attachment://${imageName}`).setDescription(altText)));
	}
	const place = placeToken(location, result);
	return place ? view.addActionRowComponents(scopeRow(result.scope, userId, place)) : view;
}
