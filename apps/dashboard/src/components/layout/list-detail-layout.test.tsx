import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ListDetailLayout } from "./list-detail-layout";

const render = (props: Partial<React.ComponentProps<typeof ListDetailLayout>> = {}) =>
	renderToStaticMarkup(<ListDetailLayout list={<p>목록</p>} detail={<p>상세</p>} listLabel="목록 판" {...props} />);

describe("ListDetailLayout", () => {
	it("splits into list and detail columns from expanded", () => {
		const html = render();
		expect(html).toContain("expanded:grid-cols-[var(--pane-list)_minmax(0,1fr)]");
		expect(html).toContain("gap-(--pane-gap)");
		expect(html).toContain("expanded:top-(--pane-sticky-top)");
	});

	it("labels the list pane as an aside", () => {
		expect(render()).toMatch(/<aside aria-label="목록 판"/);
	});

	it("shows both panes stacked by default", () => {
		expect(render()).not.toContain("max-expanded:hidden");
	});

	it("hides the detail below expanded for compactView list", () => {
		const html = render({ compactView: "list" });
		expect(html.match(/max-expanded:hidden/g)).toHaveLength(1);
		expect(html).toMatch(/<div class="min-w-0 max-expanded:hidden"><p>상세/);
	});

	it("hides the list below expanded for compactView detail", () => {
		const html = render({ compactView: "detail" });
		expect(html).toMatch(/<aside[^>]*max-expanded:hidden/);
	});
});
