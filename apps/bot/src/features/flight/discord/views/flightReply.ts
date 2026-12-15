import type { FlightLookup } from '../../application/flightGateway.ts';

type FlightReplyPayload = { content: string; files: { attachment: Buffer; name: string }[] };

export function flightReplyPayload(result: FlightLookup, label: string): FlightReplyPayload {
	if (result.kind === 'not_found') return { content: `${label} 편 정보를 찾지 못했어요.`, files: [] };
	if (result.kind === 'unavailable') return { content: result.message, files: [] };
	if (!result.card) return { content: `${result.flight.ident} 카드를 그리지 못했어요.`, files: [] };
	const updatedAt = Math.floor(result.updatedAt.getTime() / 1000);
	return { content: `-# 마지막 업데이트 <t:${updatedAt}:R>`, files: [{ attachment: result.card, name: `${label}.png` }] };
}
