import type { LegalSection } from "@/lib/legal-content";
import { markdownTwinPath } from "@/lib/markdown-twin";

export function legalMarkdown(title: string, description: string, sections: readonly LegalSection[], updated: string): string[] {
	return [
		`# ${title}`,
		"",
		description,
		"",
		...sections.flatMap((section) => [
			`## ${section.title}`,
			"",
			section.description,
			...(section.link ? ["", `[${section.link.label}](${markdownTwinPath(section.link.href)})`] : []),
			"",
		]),
		`최종 업데이트: ${updated}`,
	];
}
