"use client";

import { type RefObject, useEffect } from "react";
import { useReducedMotion } from "framer-motion";

/** Keeps the `[data-active]` child of a horizontally scrolling row in view when `activeKey` changes. */
export function useCenteredActive(rowRef: RefObject<HTMLElement | null>, activeKey: string | number) {
	const shouldReduce = useReducedMotion();

	useEffect(() => {
		const row = rowRef.current;
		const active = row?.querySelector<HTMLElement>("[data-active]");
		if (!row || !active) return;
		// scrollIntoView would also scroll the page, so only the row moves.
		const center = active.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft + active.offsetWidth / 2;
		row.scrollTo({ left: center - row.clientWidth / 2, behavior: shouldReduce ? "auto" : "smooth" });
	}, [rowRef, activeKey, shouldReduce]);
}
