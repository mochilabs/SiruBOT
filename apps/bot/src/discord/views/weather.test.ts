import type { WeatherResult } from '@sirubot/utils/weather';
import { ButtonStyle, ComponentType, type APIButtonComponentWithCustomId } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { weatherId } from '../customIds.ts';
import { decodeWeatherPlace, weatherView } from './weather.ts';

const day = {
	date: '2026-12-23',
	weatherCode: 1,
	weatherTextKo: '맑음',
	tempMin: -5.4,
	tempMax: 3.6,
	precipitationProbabilityMaxPct: 10,
	precipitationSumMm: 0,
	windSpeedMaxKmh: 12
};
const result: WeatherResult = {
	localityName: '서울',
	country: '대한민국',
	timezone: 'Asia/Seoul',
	query: '서울',
	temperatureC: -1.2,
	feelsLikeC: -5.1,
	humidityPercent: 45,
	windSpeedKmh: 9.6,
	windDirectionDeg: 0,
	cloudCoverPercent: 32,
	precipitationMm: 0,
	weatherCode: 2,
	weatherTextKo: '구름 조금',
	isDay: true,
	airQuality: null,
	daily: [],
	scope: 'now',
	observedAt: '2026-12-23 10:00'
};
const userId = '123456789012345678';

function render(data: WeatherResult, options: { location?: string; imageName?: string | null } = {}) {
	const json = weatherView(data, { userId, location: options.location ?? '서울', imageName: options.imageName ?? null }).toJSON();
	const text = json.components.flatMap((c) => (c.type === ComponentType.TextDisplay ? [c.content] : [])).join('\n');
	const rows = json.components.filter((c) => c.type === ComponentType.ActionRow);
	const buttons = rows.flatMap((row) => row.components as APIButtonComponentWithCustomId[]);
	return { json: JSON.stringify(json), text, rows, buttons };
}

describe('weatherView', () => {
	it('shows the title and summary next to the image, and leaves the details to it', () => {
		const { text, json } = render(result, { imageName: 'weather-now.png' });
		expect(text).toContain('서울 날씨');
		expect(text).toContain('지금 -1°, 구름 조금, 체감 -5°');
		expect(text).not.toContain('습도');
		expect(json).toContain('attachment://weather-now.png');
	});

	it('writes the details out when the image could not be drawn', () => {
		const { text } = render(result);
		expect(text).toContain('습도 45%');
		expect(text).toContain('2026-12-23 10:00 기준');
		const week = render({ ...result, scope: 'week', daily: [day, { ...day, date: '2026-12-24', tempMin: -9 }] }).text;
		expect(week).toContain('이번 주 -9~4°');
		expect(week).toContain('- 12월 24일 (목), -9~4°, 맑음, 강수확률 10%');
	});

	it('has one row of days with only the current one in blue, each able to reload on its own', () => {
		const { rows, buttons } = render({ ...result, scope: 'tomorrow', daily: [day] }, { location: '강원특별자치도 춘천시 후평동' });
		expect(rows).toHaveLength(1);
		expect(buttons.map((b) => b.label)).toEqual(['지금', '오늘', '내일', '이번 주']);
		expect(buttons.filter((b) => b.style === ButtonStyle.Primary).map((b) => b.label)).toEqual(['내일']);
		const id = weatherId.decode(buttons[3]!.custom_id);
		expect(id).toMatchObject({ scope: 'week', userId });
		expect(decodeWeatherPlace(id!.place)).toBe('강원특별자치도 춘천시 후평동');
	});

	it('falls back to a shorter name, then to no buttons, when the location is too long for an id', () => {
		const location = '가'.repeat(60);
		const id = weatherId.decode(render(result, { location }).buttons[0]!.custom_id);
		expect(decodeWeatherPlace(id!.place)).toBe('서울');
		expect(render({ ...result, query: location, localityName: location }, { location }).rows).toHaveLength(0);
	});
});
