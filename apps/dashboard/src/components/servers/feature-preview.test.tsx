// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FEATURE_PREVIEW_SLOT_ID, FeaturePreview, FeaturePreviewPane, FeaturePreviewRegistryProvider, useFeaturePreviewRegistry } from "./feature-preview";

let host: HTMLDivElement;
let root: Root;

const render = (node: ReactNode) => act(async () => root.render(node));

function stubViewport(xlarge: boolean) {
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: xlarge && query.includes("1600px"),
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
}

function Page({ withPreview }: { withPreview: boolean }) {
	const { count, registry } = useFeaturePreviewRegistry();
	return (
		<FeaturePreviewRegistryProvider value={registry}>
			<p data-testid="count">{count}</p>
			<div id="inline">{withPreview && <FeaturePreview label="샘플"><span>내용</span></FeaturePreview>}</div>
			<FeaturePreviewPane />
		</FeaturePreviewRegistryProvider>
	);
}

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("FeaturePreview", () => {
	it("renders inline below xlarge", async () => {
		stubViewport(false);
		await render(<Page withPreview />);
		expect(host.querySelector("#inline")?.textContent).toBe("내용");
		expect(host.querySelector(`#${FEATURE_PREVIEW_SLOT_ID}`)?.textContent).toBe("");
		expect(host.querySelector("[data-testid=count]")?.textContent).toBe("0");
	});

	it("portals into the slot at xlarge and registers itself", async () => {
		stubViewport(true);
		await render(<Page withPreview />);
		expect(host.querySelector("#inline")?.textContent).toBe("");
		expect(host.querySelector(`#${FEATURE_PREVIEW_SLOT_ID}`)?.textContent).toBe("내용");
		expect(host.querySelector("[data-testid=count]")?.textContent).toBe("1");
	});

	it("unregisters when the preview goes away", async () => {
		stubViewport(true);
		await render(<Page withPreview />);
		await render(<Page withPreview={false} />);
		expect(host.querySelector("[data-testid=count]")?.textContent).toBe("0");
	});

	it("falls back to inline when the slot is missing", async () => {
		stubViewport(true);
		await render(<FeaturePreview><span>내용</span></FeaturePreview>);
		expect(host.textContent).toBe("내용");
	});
});
