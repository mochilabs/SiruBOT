import { FAQ_ITEMS } from "@/components/home/faq-items";
import { markdownResponse } from "@/lib/markdown-twin";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-metadata";

export const dynamic = "force-static";

const PAGES = [
	["음악 차트", "/track"],
	["오하아사 순위 기록", "/ohaasa"],
	["만든 사람들", "/contributors"],
	["이용약관", "/terms.md"],
	["개인정보처리방침", "/privacy.md"],
	["오픈소스 라이선스", "/licenses.md"],
] as const;

export function GET() {
	return markdownResponse([
		`# ${SITE_TITLE}`,
		"",
		SITE_DESCRIPTION,
		"",
		"## 자주 묻는 질문",
		"",
		...FAQ_ITEMS.flatMap((item) => [`### ${item.question}`, "", item.answer, ""]),
		"## 더 보기",
		"",
		...PAGES.map(([label, href]) => `- [${label}](${href})`),
	]);
}
