import type { OhaasaHistoryResponse } from "@sirubot/utils/dataApiContract";

import { auth } from "@/lib/auth";
import { fetchDataApi } from "@/lib/data-api/client";
import { markdownResponse,markdownUnavailable } from "@/lib/markdown-twin";
import { rankSigns } from "@/lib/ohaasa-history";
import { guardRateLimit, publicReadLimit, rateKey } from "@/lib/rate-limit";
import { ZODIAC_KO } from "@/lib/zodiac";

export const dynamic = "force-dynamic";

const DAYS = 30;

export async function GET(request: Request) {
	const session = await auth();
	const limit = publicReadLimit(session?.user?.id, request.headers);
	const limited = await guardRateLimit(rateKey("ohaasa-history", limit.subject), limit.rule);
	if (limited) return limited;

	const data = await fetchDataApi<OhaasaHistoryResponse>(`/v1/ohaasa/history?days=${DAYS}`);
	if (!data || !Array.isArray(data.days)) return markdownUnavailable("운세 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");

	const latest = data.days.at(-1);
	const latestOrder = latest
		? Object.entries(latest.ranks)
				.sort(([, a], [, b]) => a - b)
				.map(([code, rank]) => `${rank}. ${ZODIAC_KO[code] ?? code}`)
		: [];

	return markdownResponse([
		"# 오하아사 순위 기록",
		"",
		"아사히 TV 오하아사의 별자리 순위를 날마다 모아 둔 기록이에요.",
		"",
		...(latest ? [`## ${latest.date} 순위`, "", ...latestOrder, ""] : []),
		`## 최근 ${data.days.length}일 평균 순위`,
		"",
		"| 별자리 | 평균 순위 | 1위 | 12위 |",
		"| --- | --- | --- | --- |",
		...rankSigns(data.days).map((sign) => `| ${sign.ko} | ${sign.average === null ? "-" : sign.average.toFixed(1)} | ${sign.firsts} | ${sign.lasts} |`),
	]);
}
