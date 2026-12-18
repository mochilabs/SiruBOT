import { useSyncExternalStore } from "react";

import { type Breakpoint, maxWidth, minWidth,WINDOW_CLASS_MIN } from "@/lib/breakpoints";

import { useMediaQuery } from "./use-media-query";

export type WindowClass = "compact" | "medium" | "expanded" | "large" | "xlarge";

const ORDERED = (Object.entries(WINDOW_CLASS_MIN) as [Exclude<WindowClass, "compact">, number][]).sort((a, b) => b[1] - a[1]);

function readWindowClass(): WindowClass {
	const match = ORDERED.find(([, min]) => window.matchMedia(`(min-width: ${min}px)`).matches);
	return match ? match[0] : "compact";
}

function subscribe(onChange: () => void) {
	const queries = ORDERED.map(([, min]) => window.matchMedia(`(min-width: ${min}px)`));
	for (const q of queries) q.addEventListener("change", onChange);
	return () => {
		for (const q of queries) q.removeEventListener("change", onChange);
	};
}

export function useWindowClass(): WindowClass {
	return useSyncExternalStore(subscribe, readWindowClass, () => "compact");
}

export function useMinWidth(bp: Breakpoint): boolean {
	return useMediaQuery(minWidth(bp));
}

export function useMaxWidth(bp: Breakpoint): boolean {
	return useMediaQuery(maxWidth(bp));
}
