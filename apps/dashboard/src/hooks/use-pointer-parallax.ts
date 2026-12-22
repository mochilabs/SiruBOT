"use client";

import { useEffect } from "react";
import { type MotionValue, useMotionValue, useReducedMotion, useSpring } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";

const { stiffness, damping } = M3_SPRING.standard.slowSpatial;

/** Mouse position over the viewport as smoothed values from -1 to 1; stays at 0 for touch and reduced motion. */
export function usePointerParallax(enabled: boolean): { x: MotionValue<number>; y: MotionValue<number> } {
	const shouldReduce = useReducedMotion();
	const rawX = useMotionValue(0);
	const rawY = useMotionValue(0);
	const x = useSpring(rawX, { stiffness, damping });
	const y = useSpring(rawY, { stiffness, damping });

	useEffect(() => {
		if (!enabled || shouldReduce) return undefined;
		const reset = () => {
			rawX.set(0);
			rawY.set(0);
		};
		const onMove = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") return;
			rawX.set((event.clientX / window.innerWidth) * 2 - 1);
			rawY.set((event.clientY / window.innerHeight) * 2 - 1);
		};
		window.addEventListener("pointermove", onMove, { passive: true });
		document.documentElement.addEventListener("pointerleave", reset);
		return () => {
			window.removeEventListener("pointermove", onMove);
			document.documentElement.removeEventListener("pointerleave", reset);
			reset();
		};
	}, [enabled, shouldReduce, rawX, rawY]);

	return { x, y };
}
