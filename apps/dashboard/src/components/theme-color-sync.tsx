"use client";

import { useEffect } from "react";

function applyThemeColor() {
	const color = getComputedStyle(document.documentElement).getPropertyValue("--surface-1").trim();
	if (!color) return;
	const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
	if (metas.length === 0) {
		const meta = document.createElement("meta");
		meta.name = "theme-color";
		meta.content = color;
		document.head.appendChild(meta);
		return;
	}
	metas.forEach((meta) => {
		meta.content = color;
	});
}

// next-themes swaps the <html> class in its own effect, which runs after ours,
// so read --surface-1 only once the class has actually changed.
export function ThemeColorSync() {
	useEffect(() => {
		applyThemeColor();
		const observer = new MutationObserver(applyThemeColor);
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
		return () => observer.disconnect();
	}, []);

	return null;
}
