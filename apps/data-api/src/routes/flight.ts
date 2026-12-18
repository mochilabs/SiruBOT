import type { FastifyInstance } from 'fastify';
import { AIRLINE_IATA_TO_ICAO, flightStatusRequestSchema, type FlightStatusResponse } from '@sirubot/utils';
import { serveCached, DataApiError } from './serveCached.ts';
import { sendError } from './common.ts';
import {
	FLIGHT_CACHE_ACTIVE_SECONDS,
	FLIGHT_CACHE_MISSING_SECONDS,
	FLIGHT_CACHE_SETTLED_SECONDS,
	fetchFlightStatsFlight,
	flightCacheKey,
	toFlightStatus
} from '../providers/flightStats.ts';

export function registerFlightRoutes(fastify: FastifyInstance): void {
	fastify.post('/v1/flight/status', async (request, reply) => {
		try {
			const { iata, number } = flightStatusRequestSchema.parse(request.body);
			if (!AIRLINE_IATA_TO_ICAO[iata]) throw new DataApiError(404, 'flight_unknown_airline', '지원하지 않는 항공사예요.');

			const today = new Date().toISOString().slice(0, 10);
			const { data } = await serveCached<FlightStatusResponse>({
				route: 'flight',
				key: flightCacheKey(iata, number, today),
				ttlSeconds: (res) =>
					!res.flight
						? FLIGHT_CACHE_MISSING_SECONDS
						: res.flight.phase === 'departed'
							? FLIGHT_CACHE_ACTIVE_SECONDS
							: FLIGHT_CACHE_SETTLED_SECONDS,
				provider: 'flightstats',
				fetchFresh: async () => {
					const flight = await fetchFlightStatsFlight(iata, number);
					return { flight: flight ? toFlightStatus(flight, `${iata}${number}`) : null, updatedAt: new Date().toISOString() };
				}
			});
			return reply.send(data);
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
