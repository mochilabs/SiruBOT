import { articleTitle, type LegalBlock, type LegalDocument } from "@/lib/legal-content";
import { markdownTwinPath } from "@/lib/markdown-twin";

const row = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;

function blockLines(block: LegalBlock): string[] {
	if (typeof block === "string") return [block];
	if ("list" in block) return block.list.map((item) => `- ${item}`);
	if ("clauses" in block) return block.clauses.map((item, index) => `${index + 1}. ${item}`);
	if ("links" in block) return block.links.map(({ label, href }) => `- [${label}](${href.startsWith("/") ? markdownTwinPath(href) : href})`);
	const { caption, head, rows } = block.table;
	return [`**${caption}**`, "", row(head), row(head.map(() => "---")), ...rows.map(row)];
}

export function legalMarkdown({ title, intro, sections, revised, effective }: LegalDocument): string[] {
	return [
		`# ${title}`,
		"",
		`개정일: ${revised}, 시행일: ${effective}`,
		"",
		intro,
		"",
		...sections.flatMap((section, index) => [`## ${articleTitle(index, section.title)}`, "", ...section.blocks.flatMap((block) => [...blockLines(block), ""])]),
		"## 부칙",
		"",
		supplement(effective),
	];
}

export const supplement = (effective: string): string => `이 문서는 ${effective}부터 시행하며, 시행일 전에는 이전에 게시한 문서를 적용합니다.`;
