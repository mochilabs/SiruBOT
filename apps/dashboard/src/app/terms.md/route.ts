import { TERMS_OF_SERVICE } from "@/lib/legal-content";
import { legalMarkdown } from "@/lib/legal-markdown";
import { markdownResponse } from "@/lib/markdown-twin";

export const dynamic = "force-static";

export function GET() {
	return markdownResponse(legalMarkdown(TERMS_OF_SERVICE));
}
