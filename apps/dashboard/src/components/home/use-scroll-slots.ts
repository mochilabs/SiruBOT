"use client";

import { type RefObject, useState } from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";

export function useScrollSlots(targetRef: RefObject<HTMLElement | null>, totalSlots: number) {
	const [slot, setSlot] = useState(0);
	const { scrollYProgress } = useScroll({ target: targetRef, offset: ["start start", "end end"] });

	useMotionValueEvent(scrollYProgress, "change", (progress) => {
		setSlot(Math.min(totalSlots - 1, Math.max(0, Math.floor(progress * totalSlots))));
	});

	return slot;
}
