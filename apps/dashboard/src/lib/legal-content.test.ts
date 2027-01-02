import { describe, expect, it } from "vitest";

import { PRIVACY_POLICY, TERMS_OF_SERVICE } from "./legal-content";
import { legalMarkdown } from "./legal-markdown";

describe.each([PRIVACY_POLICY, TERMS_OF_SERVICE])("$title", (document) => {
	const text = legalMarkdown(document).join("\n");

	it("fills every table cell", () => {
		for (const block of document.sections.flatMap((section) => section.blocks)) {
			if (typeof block === "string" || !("table" in block)) continue;
			for (const cells of block.table.rows) {
				expect(cells).toHaveLength(block.table.head.length);
				expect(cells.every(Boolean)).toBe(true);
			}
		}
	});

	it("numbers the articles and closes with the effective date", () => {
		expect(text.match(/^## 제\d+조/gm)).toHaveLength(document.sections.length);
		expect(text).toContain(`이 문서는 ${document.effective}부터 시행`);
	});

	it("points only at articles that exist", () => {
		for (const [, title] of text.matchAll(/'([^']+)'(?:의 연락처)?로/g)) expect(document.sections.map((section) => section.title)).toContain(title);
	});
});

it("names every company that receives personal data", () => {
	const text = legalMarkdown(PRIVACY_POLICY).join("\n");
	for (const company of ["Discord Inc.", "Google LLC", "Cloudflare, Inc.", "Sentry"]) expect(text).toContain(company);
});
