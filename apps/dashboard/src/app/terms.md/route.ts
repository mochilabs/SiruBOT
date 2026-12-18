import { TERMS_SECTIONS, TERMS_UPDATED } from "@/lib/legal-content";
import { legalMarkdown } from "@/lib/legal-markdown";
import { markdownResponse } from "@/lib/markdown-twin";

export const dynamic = "force-static";

export function GET() {
	return markdownResponse(legalMarkdown("이용약관", "시루봇 서비스 이용약관이에요.", TERMS_SECTIONS, TERMS_UPDATED));
}
