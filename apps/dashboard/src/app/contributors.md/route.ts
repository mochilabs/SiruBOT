import { REPO } from "@/lib/commit-activity";
import { fetchContributors } from "@/lib/contributors";
import { markdownResponse,markdownUnavailable } from "@/lib/markdown-twin";

export const revalidate = 3600;

export async function GET() {
	const contributors = await fetchContributors().catch((error: unknown) => {
		console.error("[contributors.md] GitHub 목록 조회 실패", error);
		return null;
	});
	if (!contributors) return markdownUnavailable("GitHub에서 기여자 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");

	return markdownResponse([
		"# 만든 사람들",
		"",
		`코드, 문서, 기획으로 시루봇을 함께 만드는 분들이에요. 전체 소스 코드는 [GitHub ${REPO}](https://github.com/${REPO})에 공개되어 있어요.`,
		"",
		...contributors
			.filter((entry) => entry.type !== "Bot")
			.map((entry) => `- [${entry.login}](${entry.html_url}): 커밋 ${entry.contributions.toLocaleString("ko-KR")}개`),
	]);
}
