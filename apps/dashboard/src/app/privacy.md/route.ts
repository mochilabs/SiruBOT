import { PRIVACY_SECTIONS, PRIVACY_UPDATED } from "@/lib/legal-content";
import { legalMarkdown } from "@/lib/legal-markdown";
import { markdownResponse } from "@/lib/markdown-twin";

export const dynamic = "force-static";

export function GET() {
	return markdownResponse(legalMarkdown("개인정보처리방침", "시루봇의 개인정보 수집, 이용, 보관 기준을 안내해요.", PRIVACY_SECTIONS, PRIVACY_UPDATED));
}
