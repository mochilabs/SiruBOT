import { NextResponse } from "next/server";
import { ohaasaHistoryQuerySchema, type OhaasaHistoryResponse } from "@sirubot/utils/dataApiContract";

import { auth } from "@/lib/auth";
import { fetchDataApi } from "@/lib/data-api/client";
import { guardRateLimit, publicReadLimit, rateKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
	const session = await auth();
	const limit = publicReadLimit(session?.user?.id);
	const limited = await guardRateLimit(rateKey("ohaasa-history", limit.subject), limit.rule);
	if (limited) return limited;

	const { searchParams } = new URL(request.url);
	const parsed = ohaasaHistoryQuerySchema.safeParse({ days: searchParams.get("days") || undefined });
	if (!parsed.success) return NextResponse.json({ error: "올바르지 않은 요청 형식" }, { status: 400 });

	const data = await fetchDataApi<OhaasaHistoryResponse>(`/v1/ohaasa/history?days=${parsed.data.days}`);
	if (!data || !Array.isArray(data.days)) {
		return NextResponse.json({ error: "운세 기록 불러오기 실패" }, { status: 502 });
	}
	return NextResponse.json({ days: data.days } satisfies OhaasaHistoryResponse);
}
