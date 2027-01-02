import { describe, expect, it } from 'vitest';
import { findFlightMentions } from './flight.ts';

describe('findFlightMentions', () => {
	it('finds IATA flight codes with and without a space', () => {
		expect(findFlightMentions('OZ703 타고 가요')).toEqual([{ iata: 'OZ', number: '703', icao: 'AAR' }]);
		expect(findFlightMentions('KE 123 지연이래')).toEqual([{ iata: 'KE', number: '123', icao: 'KAL' }]);
		expect(findFlightMentions('7C1101 탑승')[0]?.icao).toBe('JJA');
	});

	it('ignores unknown airlines, lowercase words and embedded tokens', () => {
		expect(findFlightMentions('A320 H264 as 1 to 5 XX123')).toEqual([]);
		expect(findFlightMentions('abcOZ703')).toEqual([]);
	});

	it('dedupes and respects the limit', () => {
		expect(findFlightMentions('OZ703 OZ703 KE123', 5)).toHaveLength(2);
		expect(findFlightMentions('OZ703 KE123')).toHaveLength(1);
	});
});
