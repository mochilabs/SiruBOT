import type { Metadata } from "next";

import { LegalDocumentPage } from "@/components/legal/legal-document-page";
import { TERMS_OF_SERVICE } from "@/lib/legal-content";
import { markdownAlternates } from "@/lib/markdown-twin";

export const metadata: Metadata = {
	title: TERMS_OF_SERVICE.title,
	description: TERMS_OF_SERVICE.summary,
	alternates: markdownAlternates(TERMS_OF_SERVICE.path),
};

export default function TermsPage() {
	return <LegalDocumentPage document={TERMS_OF_SERVICE} />;
}
