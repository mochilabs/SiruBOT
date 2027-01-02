import { flightStatusResponseSchema, type FlightMention, type FlightStatus } from '@sirubot/utils';
import type { AppLogger } from '../../../lib/appLogger.ts';

const FLIGHT_TIMEOUT_MS = 15_000;

export type FlightLookup =
	{ kind: 'ok'; flight: FlightStatus; card: Buffer | null; updatedAt: Date } | { kind: 'not_found' } | { kind: 'unavailable'; message: string };

export interface FlightGatewayDeps {
	logger: Pick<AppLogger, 'debug'>;
	baseUrl: () => string | null;
	authHeaders: () => Record<string, string>;
	/** 조회는 crawler, 카드 렌더는 data-api가 해요. */
	requestStatus: (mention: Pick<FlightMention, 'iata' | 'number'>) => Promise<Response>;
}

async function post(deps: FlightGatewayDeps, path: string, body: unknown): Promise<Response | null> {
	const base = deps.baseUrl();
	if (!base) return null;
	try {
		return await fetch(`${base}${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', ...deps.authHeaders() },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(FLIGHT_TIMEOUT_MS)
		});
	} catch (error) {
		deps.logger.debug(`[flightGateway] ${path} failed: ${error instanceof Error ? error.message : String(error)}`);
		return null;
	}
}

export async function lookupFlight(deps: FlightGatewayDeps, mention: Pick<FlightMention, 'iata' | 'number'>): Promise<FlightLookup> {
	const statusRes = await deps.requestStatus(mention).catch((error) => {
		deps.logger.debug(`[flightGateway] status failed: ${error instanceof Error ? error.message : String(error)}`);
		return null;
	});
	if (!statusRes) return { kind: 'unavailable', message: '항공편 조회 서버에 연결하지 못했어요.' };
	if (!statusRes.ok) {
		const error = (await statusRes.json().catch(() => null)) as { message?: string } | null;
		return { kind: 'unavailable', message: error?.message ?? '항공편을 조회하지 못했어요.' };
	}
	const parsed = flightStatusResponseSchema.safeParse(await statusRes.json().catch(() => null));
	if (!parsed.success) return { kind: 'unavailable', message: '항공편 조회 결과를 읽지 못했어요.' };
	if (!parsed.data.flight) return { kind: 'not_found' };

	const imageRes = await post(deps, '/v1/image/flight', parsed.data.flight);
	const card = imageRes?.ok ? Buffer.from(await imageRes.arrayBuffer()) : null;
	const updatedAt = parsed.data.updatedAt ? new Date(parsed.data.updatedAt) : new Date();
	return { kind: 'ok', flight: parsed.data.flight, card, updatedAt: Number.isNaN(updatedAt.getTime()) ? new Date() : updatedAt };
}
