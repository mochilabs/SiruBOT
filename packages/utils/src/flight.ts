import { z } from 'zod';

/** IATA 항공사 코드 → ICAO. AeroAPI는 모호함을 피하려고 ICAO 편명을 권장해요. */
export const AIRLINE_IATA_TO_ICAO: Readonly<Record<string, string>> = {
	KE: 'KAL',
	OZ: 'AAR',
	LJ: 'JNA',
	TW: 'TWB',
	'7C': 'JJA',
	BX: 'ABL',
	RS: 'ASV',
	ZE: 'ESR',
	RF: 'EOK',
	YP: 'APZ',
	JL: 'JAL',
	NH: 'ANA',
	MM: 'APJ',
	GK: 'JJP',
	CX: 'CPA',
	HX: 'CRK',
	UO: 'HKE',
	CI: 'CAL',
	BR: 'EVA',
	SQ: 'SIA',
	TR: 'TGW',
	TG: 'THA',
	VN: 'HVN',
	VJ: 'VJC',
	PR: 'PAL',
	'5J': 'CEB',
	MH: 'MAS',
	AK: 'AXM',
	GA: 'GIA',
	CA: 'CCA',
	MU: 'CES',
	CZ: 'CSN',
	HU: 'CHH',
	EK: 'UAE',
	QR: 'QTR',
	EY: 'ETD',
	TK: 'THY',
	LH: 'DLH',
	LX: 'SWR',
	OS: 'AUA',
	AF: 'AFR',
	KL: 'KLM',
	BA: 'BAW',
	IB: 'IBE',
	AY: 'FIN',
	SK: 'SAS',
	AZ: 'ITY',
	UA: 'UAL',
	AA: 'AAL',
	DL: 'DAL',
	WN: 'SWA',
	B6: 'JBU',
	AS: 'ASA',
	HA: 'HAL',
	AC: 'ACA',
	WS: 'WJA',
	QF: 'QFA',
	NZ: 'ANZ',
	AI: 'AIC',
	ET: 'ETH',
	SU: 'AFL'
};

export interface FlightMention {
	iata: string;
	number: string;
	icao: string;
}

const FLIGHT_PATTERN = /(?<![A-Za-z0-9])([A-Z][A-Z0-9]|[0-9][A-Z]) ?(\d{1,4})(?![A-Za-z0-9])/gu;

export function findFlightMentions(text: string, limit = 1): FlightMention[] {
	const found: FlightMention[] = [];
	const seen = new Set<string>();
	for (const match of text.matchAll(FLIGHT_PATTERN)) {
		const iata = match[1];
		const number = String(Number(match[2]));
		const icao = AIRLINE_IATA_TO_ICAO[iata];
		if (!icao || number === '0') continue;
		const key = `${icao}${number}`;
		if (seen.has(key)) continue;
		seen.add(key);
		found.push({ iata, number, icao });
		if (found.length >= limit) break;
	}
	return found;
}

export const FLIGHT_PHASES = ['scheduled', 'departed', 'arrived', 'cancelled', 'diverted'] as const;
export type FlightPhase = (typeof FLIGHT_PHASES)[number];

export const flightStatusRequestSchema = z.object({
	iata: z.string().min(2).max(2),
	number: z.string().regex(/^\d{1,4}$/u)
});
export type FlightStatusRequest = z.infer<typeof flightStatusRequestSchema>;

const flightEndpointSchema = z.object({
	iata: z.string().nullable(),
	city: z.string().nullable(),
	name: z.string().nullable(),
	timezone: z.string().nullable(),
	terminal: z.string().nullable(),
	gate: z.string().nullable(),
	scheduled: z.string().nullable(),
	actualOrEstimated: z.string().nullable(),
	isActual: z.boolean()
});

export const flightStatusSchema = z.object({
	ident: z.string(),
	airline: z.string().nullable(),
	phase: z.enum(FLIGHT_PHASES),
	statusText: z.string(),
	delayMinutes: z.number().nullable(),
	progressPercent: z.number().min(0).max(100).nullable(),
	aircraftType: z.string().nullable(),
	origin: flightEndpointSchema,
	destination: flightEndpointSchema
});
export type FlightStatus = z.infer<typeof flightStatusSchema>;
export type FlightEndpoint = z.infer<typeof flightEndpointSchema>;

// updatedAt is when data-api fetched the flight, which can trail the request by its cache TTL. Optional for older cached entries.
export const flightStatusResponseSchema = z.object({ flight: flightStatusSchema.nullable(), updatedAt: z.string().optional() });
export type FlightStatusResponse = z.infer<typeof flightStatusResponseSchema>;
