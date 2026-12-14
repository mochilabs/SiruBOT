import { describe, expect, it } from 'vitest';
import type { FlightStatus } from '@sirubot/utils';
import { delayLabel, formatLocalTime, remainingText, renderFlightCard, terminalLabel, timeCaption } from './flightCard.tsx';

const end = (iata: string, timezone: string) => ({
	iata,
	city: '도시',
	name: null,
	timezone,
	terminal: '2',
	gate: '264',
	scheduled: '2026-12-11T10:20:00Z',
	actualOrEstimated: '2026-12-11T10:29:00Z',
	isActual: true
});

const flight: FlightStatus = {
	ident: 'OZ703',
	airline: 'OZ',
	phase: 'departed',
	statusText: 'En Route',
	delayMinutes: 23,
	progressPercent: 80,
	aircraftType: 'A333',
	origin: end('ICN', 'Asia/Seoul'),
	destination: end('MNL', 'Asia/Manila')
};

describe('flight card helpers', () => {
	it('formats local time in the airport zone', () => {
		expect(formatLocalTime('2026-12-11T10:29:00Z', 'Asia/Seoul')).toBe('19:29');
		expect(formatLocalTime(null, null)).toBe('--:--');
	});

	it('labels delays', () => {
		expect(delayLabel(2).text).toBe('정시');
		expect(delayLabel(23)).toEqual({ text: '23분 지연', color: '#fbbf24' });
		expect(delayLabel(-12).text).toBe('12분 일찍');
	});

	it('computes the remaining time', () => {
		expect(remainingText('2026-12-11T12:00:00Z', Date.parse('2026-12-11T10:51:00Z'))).toBe('도착까지 1시간 9분');
		expect(remainingText('2026-12-11T12:00:00Z', Date.parse('2026-12-11T13:00:00Z'))).toBeNull();
	});

	it('shows the timetable time only when the time changed', () => {
		const base = { scheduled: '2026-12-11T06:45:00Z', timezone: 'Asia/Seoul', isActual: false };
		expect(timeCaption({ ...base, actualOrEstimated: '2026-12-11T06:45:00Z' })).toBe('예정');
		expect(timeCaption({ ...base, actualOrEstimated: null })).toBe('예정');
		expect(timeCaption({ ...base, actualOrEstimated: '2026-12-11T07:10:00Z', isActual: true })).toBe('실제 · 계획 15:45');
	});

	it('keeps T only on numbered terminals', () => {
		expect(terminalLabel('2')).toBe('T2');
		expect(terminalLabel('2A')).toBe('T2A');
		expect(terminalLabel('D')).toBe('터미널 D');
	});

	it('renders a PNG', async () => {
		const png = await renderFlightCard(flight, Date.parse('2026-12-11T13:00:00Z'));
		expect(png.subarray(0, 4).toString('hex')).toBe('89504e47');
	});
});
