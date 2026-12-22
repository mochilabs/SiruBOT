"use client";

import { useEffect } from "react";
import { type MotionValue, useReducedMotion, useSpring } from "framer-motion";

/** Overdamped, so it eases after the mouse and never bounces. */
const DRIFT_SPRING = { stiffness: 50, damping: 20, restDelta: 0.001, restSpeed: 0.001 };

export interface PointerDrift {
	x: MotionValue<number>;
	y: MotionValue<number>;
}

/** Smoothed mouse position over the viewport, from -1 to 1. Stays at 0 for touch and reduced motion. */
export function usePointerDrift(): PointerDrift {
	const shouldReduce = useReducedMotion();
	const x = useSpring(0, DRIFT_SPRING);
	const y = useSpring(0, DRIFT_SPRING);

	useEffect(() => {
		if (shouldReduce) return undefined;
		const root = document.documentElement;
		const onMove = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") return;
			x.set((event.clientX / window.innerWidth) * 2 - 1);
			y.set((event.clientY / window.innerHeight) * 2 - 1);
		};
		const onLeave = () => {
			x.set(0);
			y.set(0);
		};
		window.addEventListener("pointermove", onMove, { passive: true });
		root.addEventListener("pointerleave", onLeave);
		return () => {
			window.removeEventListener("pointermove", onMove);
			root.removeEventListener("pointerleave", onLeave);
			onLeave();
		};
	}, [shouldReduce, x, y]);

	return { x, y };
}
