import { BUNDLED_ASSETS } from "@/components/licenses/bundled-assets";
import licenseData from "@/generated/open-source-licenses.json";
import { markdownResponse } from "@/lib/markdown-twin";

export const dynamic = "force-static";

export function GET() {
	return markdownResponse([
		"# 오픈소스 라이선스",
		"",
		"시루봇에 포함된 오픈소스 자산과 코드 의존성 전체 라이선스 고지예요.",
		"",
		"## 임베디드 자산",
		"",
		"npm 패키지가 아니라 레포에 파일로 포함돼요. 시루 캐릭터와 로고는 오픈소스가 아니에요.",
		"",
		...BUNDLED_ASSETS.map((entry) => `- [${entry.name}](${entry.source}): ${entry.license}. ${entry.usage}${entry.note ? ` ${entry.note}` : ""}`),
		"",
		`## 코드 의존성 (${licenseData.total}개)`,
		"",
		...licenseData.groupSummary.map((group) => `- ${group.license}: ${group.count}개`),
		"",
		...licenseData.entries.map((entry) => `- ${entry.url ? `[${entry.name}](${entry.url})` : entry.name}: ${entry.license}`),
	]);
}
