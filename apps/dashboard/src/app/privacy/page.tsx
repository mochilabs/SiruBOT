import type { Metadata } from "next";

import { LegalDocumentPage } from "@/components/legal/legal-document-page";
import { PRIVACY_POLICY } from "@/lib/legal-content";
import { markdownAlternates } from "@/lib/markdown-twin";

export const metadata: Metadata = {
	title: PRIVACY_POLICY.title,
	description: PRIVACY_POLICY.summary,
	alternates: markdownAlternates(PRIVACY_POLICY.path),
};

export default function PrivacyPage() {
	return <LegalDocumentPage document={PRIVACY_POLICY} />;
}
