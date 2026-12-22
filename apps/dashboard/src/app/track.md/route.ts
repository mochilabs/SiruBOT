import { auth } from "@/lib/auth";
import { markdownResponse,markdownUnavailable } from "@/lib/markdown-twin";
import { guardRateLimit, publicReadLimit, rateKey } from "@/lib/rate-limit";
import { fetchChart } from "@/lib/track-chart";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	const session = await auth();
	const limit = publicReadLimit(session?.user?.id, request.headers);
	const limited = await guardRateLimit(rateKey("tracks-get", limit.subject), limit.rule);
	if (limited) return limited;

	const chart = await fetchChart({ period: "week", query: "", page: 1 }).catch((error: unknown) => {
		console.error("[track.md] chart fetch failed", error);
		return null;
	});
	if (!chart) return markdownUnavailable("차트를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");

	return markdownResponse([
		"# 음악 차트",
		"",
		"Discord에서 시루봇이 많이 재생한 곡이에요. 이번 주 순위예요.",
		"",
		`이번 주 ${chart.totalCount.toLocaleString("ko-KR")}곡, ${chart.totalPlays.toLocaleString("ko-KR")}회 재생`,
		"",
		...chart.entries.map((entry) => {
			const title = entry.url ? `[${entry.title}](${entry.url})` : entry.title;
			return `${entry.rank}. ${title} - ${entry.artist} (${entry.plays.toLocaleString("ko-KR")}회)`;
		}),
	]);
}
