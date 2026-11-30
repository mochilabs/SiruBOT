// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeColorSync } from "./theme-color-sync";

const SURFACE = { dark: "#2b2023", light: "#ffffff" } as const;

describe("ThemeColorSync", () => {
	let container: HTMLDivElement;
	let root: Root;
	let style: HTMLStyleElement;

	beforeEach(() => {
		vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
		style = document.createElement("style");
		style.textContent = `.dark { --surface-1: ${SURFACE.dark}; } .light { --surface-1: ${SURFACE.light}; }`;
		document.head.appendChild(style);
		document.documentElement.className = "dark";
		const meta = document.createElement("meta");
		meta.name = "theme-color";
		meta.content = SURFACE.dark;
		document.head.appendChild(meta);
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	});

	afterEach(() => {
		act(() => root.unmount());
		container.remove();
		style.remove();
		document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
		document.documentElement.className = "";
		vi.unstubAllGlobals();
	});

	const metaColor = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

	it("follows the <html> theme class in the same step it changes", async () => {
		act(() => root.render(<ThemeColorSync />));
		expect(metaColor()).toBe(SURFACE.dark);

		document.documentElement.className = "light";
		await act(async () => {});
		expect(metaColor()).toBe(SURFACE.light);

		document.documentElement.className = "dark";
		await act(async () => {});
		expect(metaColor()).toBe(SURFACE.dark);
	});
});
