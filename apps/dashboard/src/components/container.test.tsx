import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Container from "./container";

describe("Container", () => {
	it("caps default pages at max-w-7xl with page margin", () => {
		const html = renderToStaticMarkup(<Container><p>본문</p></Container>);
		expect(html).toContain("max-w-7xl");
		expect(html).toContain("px-(--page-margin)");
		expect(html).not.toContain("xlarge:max-w-(--page-max-xl)");
		expect(html).not.toContain("expanded:max-w-none");
	});

	it("widens to --page-max-xl at xlarge when wide is set without appShell", () => {
		const html = renderToStaticMarkup(<Container wide><p>본문</p></Container>);
		expect(html).toContain("xlarge:max-w-(--page-max-xl)");
	});

	it("stays edge-to-edge in appShell even if wide is also passed", () => {
		const shellOnly = renderToStaticMarkup(<Container appShell><p>본문</p></Container>);
		const shellAndWide = renderToStaticMarkup(<Container wide appShell><p>본문</p></Container>);
		for (const html of [shellOnly, shellAndWide]) {
			expect(html).toContain("expanded:max-w-none");
			expect(html).toContain("expanded:px-0");
			expect(html).not.toContain("xlarge:max-w-(--page-max-xl)");
		}
	});
});
