import { describe, expect, it } from 'vitest';
import { extractNextData, toFlightStatus, type FlightStatsFlight } from './flightStats.ts';

describe('flightStats', () => {
	it('extracts __NEXT_DATA__ from both script-tag and inline assignment formats', () => {
		const scriptHtml = '<html><script id="__NEXT_DATA__" type="application/json">{"props":{"a":1}}</script></html>';
		expect(extractNextData(scriptHtml)).toEqual({ props: { a: 1 } });

		const inlineHtml =
			'<div></div><script>__NEXT_DATA__ = {"props":{"initialState":{"flightTracker":{"flight":{"flightId":123,"note":"a;b{c}"}}}}};__NEXT_LOADED_PAGES__=[];</script>';
		expect(extractNextData(inlineHtml)).toEqual({
			props: { initialState: { flightTracker: { flight: { flightId: 123, note: 'a;b{c}' } } } }
		});
	});

	it('maps a departed flight with delay, progress, and airport metadata', () => {
		const flight: FlightStatsFlight = {
			flightId: 1424443715,
			flightNote: { hasDepartedGate: true, hasDepartedRunway: true, landed: false, canceled: false },
			schedule: {
				scheduledDepartureUTC: '2026-12-11T10:20:00.000Z',
				estimatedActualDepartureUTC: '2026-12-11T10:29:00.000Z',
				estimatedActualDepartureTitle: 'Actual',
				scheduledArrivalUTC: '2026-12-11T14:30:00.000Z',
				estimatedActualArrivalUTC: '2026-12-11T14:53:00.000Z',
				estimatedActualArrivalTitle: 'Estimated'
			},
			status: {
				statusCode: 'A',
				status: 'Departed',
				statusDescription: 'Delayed by 23m',
				delay: { departure: { minutes: 9 }, arrival: { minutes: 23 } }
			},
			resultHeader: { carrier: { name: 'Asiana Airlines', fs: 'OZ' } },
			departureAirport: {
				iata: 'ICN',
				city: 'Seoul',
				name: 'Seoul Incheon International Airport',
				timeZoneRegionName: 'Asia/Seoul',
				terminal: '2',
				gate: '264',
				times: { estimatedActual: { title: 'Actual' } }
			},
			arrivalAirport: {
				iata: 'MNL',
				city: 'Manila',
				name: 'Manila Ninoy Aquino International Airport',
				timeZoneRegionName: 'Asia/Manila',
				terminal: '1',
				gate: null,
				times: { estimatedActual: { title: 'Estimated' } }
			},
			additionalFlightInfo: { equipment: { iata: '333', name: 'Airbus A330-300' } }
		};

		const now = Date.parse('2026-12-11T12:41:00.000Z');
		const status = toFlightStatus(flight, 'OZ703', now);
		expect(status).toMatchObject({
			ident: 'OZ703',
			airline: 'Asiana Airlines',
			phase: 'departed',
			statusText: 'Departed · Delayed by 23m',
			delayMinutes: 23,
			progressPercent: 50,
			aircraftType: 'Airbus A330-300'
		});
		expect(status.origin).toMatchObject({ iata: 'ICN', terminal: '2', gate: '264', isActual: true });
		expect(status.destination).toMatchObject({ iata: 'MNL', terminal: '1', gate: null, isActual: false });
	});

	it('maps arrived (with early arrival), cancelled, diverted, and scheduled phases', () => {
		const arrived: FlightStatsFlight = {
			flightId: 1,
			isLanded: true,
			schedule: {
				scheduledArrivalUTC: '2026-12-11T01:45:00.000Z',
				estimatedActualArrivalUTC: '2026-12-11T01:37:00.000Z'
			},
			status: { statusCode: 'L', delay: { arrival: { minutes: 0 } } }
		};
		expect(toFlightStatus(arrived, 'JL91')).toMatchObject({ phase: 'arrived', progressPercent: 100, delayMinutes: -8 });

		expect(toFlightStatus({ flightId: 2, flightNote: { canceled: true } }, 'KE1').phase).toBe('cancelled');
		expect(toFlightStatus({ flightId: 3, status: { diverted: true } }, 'KE2').phase).toBe('diverted');
		expect(toFlightStatus({ flightId: 4, status: { statusCode: 'S' } }, 'UA1')).toMatchObject({ phase: 'scheduled', progressPercent: 0 });
	});
});
