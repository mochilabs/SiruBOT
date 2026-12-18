import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SupportingPaneLayout } from "./supporting-pane-layout";

const render = (props: Partial<React.ComponentProps<typeof SupportingPaneLayout>> = {}) =>
	renderToStaticMarkup(<SupportingPaneLayout main={<p>본문</p>} support={<p>보조</p>} supportLabel="보조 판" {...props} />);

describe("SupportingPaneLayout", () => {
	it("puts the fixed support pane on the right from expanded", () => {
		const html = render();
		expect(html).toContain("expanded:grid-cols-[minmax(0,1fr)_var(--pane-support)]");
		expect(html).toContain("gap-(--pane-gap)");
	});

	it("labels the support pane as an aside", () => {
		expect(render()).toMatch(/<aside aria-label="보조 판"/);
	});

	it("is not sticky unless asked", () => {
		expect(render()).not.toContain("expanded:sticky");
		expect(render({ stickySupport: true })).toContain("expanded:top-(--pane-sticky-top)");
	});
});
