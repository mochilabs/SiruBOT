import { createContainer, emoji } from '@sirubot/utils';
import type { WeatherResult, WeatherScope } from '@sirubot/utils/weather';
import { notice } from '../../lib/notice.ts';

const SCOPE_LABELS: Record<WeatherScope, string> = {
	now: '지금 날씨',
	today: '오늘 예보',
	tomorrow: '내일 예보',
	week: '이번 주 예보'
};

function formatTempRange(day: WeatherResult['daily'][number]): string {
	if (day.tempMin != null && day.tempMax != null) return `${day.tempMin}~${day.tempMax}°C`;
	if (day.tempMax != null) return `최고 ${day.tempMax}°C`;
	if (day.tempMin != null) return `최저 ${day.tempMin}°C`;
	return '온도 정보 없음';
}

function buildNowLines(result: WeatherResult): string[] {
	const lines: string[] = [`**${result.weatherTextKo}**`];
	if (result.temperatureC != null) {
		const feels =
			result.feelsLikeC != null && Math.abs(result.feelsLikeC - result.temperatureC) >= 0.05 ? ` (체감 ${result.feelsLikeC.toFixed(1)}°C)` : '';
		lines.push(`${emoji('thermo')} 기온 **${result.temperatureC.toFixed(1)}°C**${feels}`);
	}
	const extra: string[] = [];
	if (result.humidityPercent != null) extra.push(`${emoji('drop')} 습도 ${Math.round(result.humidityPercent)}%`);
	if (result.windSpeedKmh != null) extra.push(`${emoji('windy')} 풍속 ${result.windSpeedKmh.toFixed(1)} km/h`);
	if (result.cloudCoverPercent != null) extra.push(`${emoji('cloudy')} 구름 ${Math.round(result.cloudCoverPercent)}%`);
	if (result.precipitationMm != null && result.precipitationMm > 0) extra.push(`${emoji('rain')} 강수 ${result.precipitationMm} mm`);
	if (extra.length > 0) lines.push(extra.join(' · '));

	if (result.airQuality) {
		const { pm25, pm25GradeKo, pm10GradeKo } = result.airQuality;
		const pm25Part = pm25 != null ? `PM2.5 ${pm25.toFixed(1)}µg/m³ (${pm25GradeKo})` : 'PM2.5 정보 없음';
		const pm10Part = result.airQuality.pm10 != null ? `PM10 ${result.airQuality.pm10.toFixed(1)}µg/m³ (${pm10GradeKo})` : null;
		lines.push(`${emoji('warning')} 미세먼지 ${pm25Part}${pm10Part ? ` · ${pm10Part}` : ''}`);
	}
	return lines;
}

function buildForecastLines(result: WeatherResult): string[] {
	const day = result.daily[0];
	if (!day) return ['예보 정보를 가져올 수 없어요.'];
	const lines: string[] = [`**${day.weatherTextKo}** · ${formatTempRange(day)}`];
	const extra: string[] = [];
	if (day.precipitationProbabilityMaxPct != null) extra.push(`${emoji('rain')} 강수확률 ${Math.round(day.precipitationProbabilityMaxPct)}%`);
	if (day.precipitationSumMm != null && day.precipitationSumMm > 0) extra.push(`강수량 ${day.precipitationSumMm} mm`);
	if (day.windSpeedMaxKmh != null) extra.push(`최대풍속 ${day.windSpeedMaxKmh.toFixed(1)} km/h`);
	if (extra.length > 0) lines.push(extra.join(' · '));
	return lines;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? '';

function buildWeekLines(result: WeatherResult): string[] {
	if (result.daily.length === 0) return ['예보 정보를 가져올 수 없어요.'];
	return result.daily.map(
		(day) =>
			`${day.date.slice(5)} (${weekdayOf(day.date)}): ${day.weatherTextKo} · ${formatTempRange(day)}${day.precipitationProbabilityMaxPct != null ? ` · 강수 ${Math.round(day.precipitationProbabilityMaxPct)}%` : ''}`
	);
}

export function buildWeatherAltText(result: WeatherResult): string {
	const lines = result.scope === 'now' ? buildNowLines(result) : result.scope === 'week' ? buildWeekLines(result) : buildForecastLines(result);
	return lines.join('\n').slice(0, 1000);
}

export function weatherTextView(result: WeatherResult) {
	const locationLine = [result.localityName, result.country].filter(Boolean).join(', ');
	const lines = [`### ${emoji('sun_cloud')} ${locationLine} · ${SCOPE_LABELS[result.scope]}`, ''];
	lines.push(...(result.scope === 'now' ? buildNowLines(result) : result.scope === 'week' ? buildWeekLines(result) : buildForecastLines(result)));
	lines.push('');
	lines.push(`-# 관측 시각 ${result.observedAt || '알 수 없음'}${result.timezone ? ` (${result.timezone})` : ''}`);
	return notice(lines.join('\n'));
}

export function weatherImageView(filename: string, altText: string) {
	return createContainer().addMediaGalleryComponents((gallery) =>
		gallery.addItems((item) => item.setURL(`attachment://${filename}`).setDescription(altText))
	);
}
