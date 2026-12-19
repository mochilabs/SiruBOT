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

	it("leaves the list unpinned when stickyList is off", () => {
		const html = render({ stickyList: false });
		expect(html).not.toContain("sticky");
		expect(html).toContain("expanded:grid-cols-[var(--pane-list)_minmax(0,1fr)]");
	});

	it("pins the detail instead of the list when asked", () => {
		const html = render({ stickyList: false, stickyDetail: true });
		expect(html).toMatch(/<aside aria-label="목록 판" class="min-w-0"/);
		expect(html).toContain("expanded:sticky");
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

	it("adds the third column from xlarge only when the support pane is active", () => {
		const active = render({ support: <p>미리보기</p> });
		expect(active).toContain("xlarge:grid-cols-[var(--pane-list)_minmax(0,1fr)_var(--pane-support)]");
		expect(active).toContain("xlarge:sticky");
		const inactive = render({ support: <p>미리보기</p>, supportActive: false });
		expect(inactive).not.toContain("xlarge:grid-cols");
		expect(inactive).not.toContain("xlarge:block");
		expect(inactive).toContain("미리보기");
	});

	it("splits from large when nested next to another navigation pane", () => {
		const html = render({ splitAt: "large", compactView: "detail" });
		expect(html).toContain("large:grid-cols-[var(--pane-list)_minmax(0,1fr)]");
		expect(html).toContain("large:sticky");
		expect(html).toMatch(/<aside[^>]*max-large:hidden/);
		expect(html).not.toContain("expanded:");
	});

	it("has no support pane by default", () => {
		expect(render().match(/<aside/g)).toHaveLength(1);
	});
});
