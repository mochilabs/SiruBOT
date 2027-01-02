import { PRIVACY_POLICY } from "@/lib/legal-content";
import { legalMarkdown } from "@/lib/legal-markdown";
import { markdownResponse } from "@/lib/markdown-twin";

export const dynamic = "force-static";

export function GET() {
	return markdownResponse(legalMarkdown(PRIVACY_POLICY));
}
