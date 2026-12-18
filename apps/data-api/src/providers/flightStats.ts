import type { FlightEndpoint, FlightPhase, FlightStatus } from '@sirubot/utils';
import { DataApiError } from '../routes/serveCached.ts';

const FLIGHTSTATS_BASE_URL = 'https://www.flightstats.com/v2/flight-tracker';
const FLIGHTSTATS_TIMEOUT_MS = 10_000;
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export const FLIGHT_CACHE_ACTIVE_SECONDS = 90;
export const FLIGHT_CACHE_SETTLED_SECONDS = 30 * 60;
export const FLIGHT_CACHE_MISSING_SECONDS = 5 * 60;

export function flightCacheKey(iata: string, number: string, date: string): string {
	return `flight:${iata}${number}:${date}`;
}

export interface FlightStatsAirport {
	fs?: string | null;
	iata?: string | null;
	name?: string | null;
	city?: string | null;
	timeZoneRegionName?: string | null;
	terminal?: string | null;
	gate?: string | null;
	times?: {
		estimatedActual?: {
			title?: string | null;
		} | null;
	} | null;
}

export interface FlightStatsFlight {
	flightId?: number | null;
	isLanded?: boolean;
	flightNote?: {
		canceled?: boolean;
		landed?: boolean;
		hasDepartedGate?: boolean;
		hasDepartedRunway?: boolean;
		diverted?: boolean;
	} | null;
	schedule?: {
		scheduledDepartureUTC?: string | null;
		estimatedActualDepartureUTC?: string | null;
		estimatedActualDepartureTitle?: string | null;
		scheduledArrivalUTC?: string | null;
		estimatedActualArrivalUTC?: string | null;
		estimatedActualArrivalTitle?: string | null;
	} | null;
	status?: {
		statusCode?: string | null;
		status?: string | null;
		statusDescription?: string | null;
		diverted?: boolean;
		delay?: {
			departure?: { minutes?: number | null } | null;
			arrival?: { minutes?: number | null } | null;
		} | null;
		delayStatus?: { minutes?: number | null } | null;
	} | null;
	resultHeader?: {
		carrier?: { name?: string | null; fs?: string | null } | null;
		flightNumber?: string | null;
		diverted?: boolean;
	} | null;
	ticketHeader?: {
		carrier?: { name?: string | null; fs?: string | null } | null;
		flightNumber?: string | null;
	} | null;
	departureAirport?: FlightStatsAirport | null;
	arrivalAirport?: FlightStatsAirport | null;
	additionalFlightInfo?: {
		equipment?: { iata?: string | null; name?: string | null } | null;
	} | null;
}

function sliceJsonObject(text: string, start: number): string | null {
	if (text[start] !== '{') return null;
	let depth = 0;
	let inString = false;
	let escaped = false;
	for (let i = start; i < text.length; i++) {
		const ch = text[i];
		if (inString) {
			if (escaped) escaped = false;
			else if (ch === '\\') escaped = true;
			else if (ch === '"') inString = false;
			continue;
		}
		if (ch === '"') {
			inString = true;
		} else if (ch === '{') {
			depth++;
		} else if (ch === '}') {
			depth--;
			if (depth === 0) return text.slice(start, i + 1);
		}
	}
	return null;
}

export function extractNextData(html: string): unknown {
	const scriptMatch = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
	if (scriptMatch?.[1]) {
		try {
			return JSON.parse(scriptMatch[1]);
		} catch {
			return null;
		}
	}
	const assignMatch = html.match(/__NEXT_DATA__\s*=\s*\{/);
	if (!assignMatch || assignMatch.index === undefined) return null;
	const jsonSlice = sliceJsonObject(html, assignMatch.index + assignMatch[0].length - 1);
	if (!jsonSlice) return null;
	try {
		return JSON.parse(jsonSlice);
	} catch {
		return null;
	}
}

export async function fetchFlightStatsFlight(iata: string, number: string): Promise<FlightStatsFlight | null> {
	const url = `${FLIGHTSTATS_BASE_URL}/${encodeURIComponent(iata)}/${encodeURIComponent(number)}`;
	const res = await fetch(url, {
		headers: {
			'User-Agent': USER_AGENT,
			Accept: 'text/html,application/xhtml+xml',
			'Accept-Language': 'en-US,en;q=0.9'
		},
		signal: AbortSignal.timeout(FLIGHTSTATS_TIMEOUT_MS)
	});
	if (res.status === 404) return null;
	if (res.status === 429) throw new DataApiError(429, 'flight_rate_limited', '항공편 조회 한도에 도달했어요. 잠시 후 다시 시도해 주세요.');
	if (!res.ok) throw new DataApiError(502, 'flight_upstream_error', `항공편 조회에 실패했어요. (HTTP ${res.status})`);

	const html = await res.text();
	const parsed = extractNextData(html) as { props?: { initialState?: { flightTracker?: { flight?: FlightStatsFlight } } } } | null;
	if (!parsed) throw new DataApiError(502, 'flight_parse_error', '항공편 정보를 읽지 못했어요.');

	const flight = parsed.props?.initialState?.flightTracker?.flight;
	if (!flight || typeof flight !== 'object' || !flight.flightId) return null;
	return flight;
}

function phaseOf(flight: FlightStatsFlight): FlightPhase {
	if (flight.flightNote?.canceled || flight.status?.statusCode === 'C') return 'cancelled';
	if (flight.status?.diverted || flight.resultHeader?.diverted || flight.flightNote?.diverted) return 'diverted';
	if (flight.flightNote?.landed || flight.isLanded || flight.status?.statusCode === 'L') return 'arrived';
	if (flight.flightNote?.hasDepartedGate || flight.flightNote?.hasDepartedRunway || flight.status?.statusCode === 'A') return 'departed';
	return 'scheduled';
}

function buildEndpoint(
	airport: FlightStatsAirport | null | undefined,
	scheduled: string | null | undefined,
	actualOrEstimated: string | null | undefined,
	scheduleTitle: string | null | undefined
): FlightEndpoint {
	const title = airport?.times?.estimatedActual?.title ?? scheduleTitle ?? null;
	return {
		iata: airport?.iata ?? airport?.fs ?? null,
		city: airport?.city ?? null,
		name: airport?.name ?? null,
		timezone: airport?.timeZoneRegionName ?? null,
		terminal: airport?.terminal ?? null,
		gate: airport?.gate ?? null,
		scheduled: scheduled ?? null,
		actualOrEstimated: actualOrEstimated ?? null,
		isActual: title === 'Actual'
	};
}

function computeDelayMinutes(flight: FlightStatsFlight, phase: FlightPhase, origin: FlightEndpoint, destination: FlightEndpoint): number | null {
	const raw =
		phase === 'scheduled'
			? flight.status?.delay?.departure?.minutes
			: (flight.status?.delay?.arrival?.minutes ?? flight.status?.delayStatus?.minutes);
	if (typeof raw === 'number' && raw > 0) return Math.round(raw);

	const target = phase === 'scheduled' ? origin : destination;
	if (target.scheduled && target.actualOrEstimated) {
		const sched = Date.parse(target.scheduled);
		const est = Date.parse(target.actualOrEstimated);
		if (!Number.isNaN(sched) && !Number.isNaN(est)) return Math.round((est - sched) / 60_000);
	}
	return typeof raw === 'number' ? Math.round(raw) : null;
}

function computeProgressPercent(phase: FlightPhase, origin: FlightEndpoint, destination: FlightEndpoint, now: number): number | null {
	if (phase === 'arrived') return 100;
	if (phase === 'scheduled') return 0;
	if (phase !== 'departed') return null;

	const dep = Date.parse(origin.actualOrEstimated ?? origin.scheduled ?? '');
	const arr = Date.parse(destination.actualOrEstimated ?? destination.scheduled ?? '');
	if (Number.isNaN(dep) || Number.isNaN(arr) || arr <= dep) return null;
	return Math.min(100, Math.max(0, Math.round(((now - dep) / (arr - dep)) * 100)));
}

export function toFlightStatus(flight: FlightStatsFlight, ident: string, now = Date.now()): FlightStatus {
	const phase = phaseOf(flight);
	const origin = buildEndpoint(
		flight.departureAirport,
		flight.schedule?.scheduledDepartureUTC,
		flight.schedule?.estimatedActualDepartureUTC,
		flight.schedule?.estimatedActualDepartureTitle
	);
	const destination = buildEndpoint(
		flight.arrivalAirport,
		flight.schedule?.scheduledArrivalUTC,
		flight.schedule?.estimatedActualArrivalUTC,
		flight.schedule?.estimatedActualArrivalTitle
	);
	const carrier = flight.resultHeader?.carrier ?? flight.ticketHeader?.carrier;
	const statusText = [flight.status?.status, flight.status?.statusDescription].filter(Boolean).join(' · ');

	return {
		ident: ident,
		airline: carrier?.name ?? carrier?.fs ?? null,
		phase,
		statusText,
		delayMinutes: computeDelayMinutes(flight, phase, origin, destination),
		progressPercent: computeProgressPercent(phase, origin, destination, now),
		aircraftType: flight.additionalFlightInfo?.equipment?.name ?? flight.additionalFlightInfo?.equipment?.iata ?? null,
		origin,
		destination
	};
}
