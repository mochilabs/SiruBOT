"use client";

import { useEffect, useState } from "react";

import { M3_SPRING } from "@/components/motion/tokens";

export const SPATIAL = M3_SPRING.expressive.defaultSpatial;
export const POP = M3_SPRING.expressive.fastSpatial;
export const FADE = M3_SPRING.expressive.defaultEffects;
export const ENTER = { y: SPATIAL, opacity: FADE, scale: POP } as const;

export const GRID_VARIANTS = { hidden: {}, visible: { transition: { staggerChildren: 0.07 } } } as const;
export const TILE_VARIANTS = {
	hidden: { opacity: 0, y: 16, scale: 0.98 },
	visible: { opacity: 1, y: 0, scale: 1, transition: { y: SPATIAL, scale: SPATIAL, opacity: FADE } },
} as const;

const STILL_STEP = 3;

// Each demo loops on its own period so the tiles never tick in lockstep.
export function useStep(active: boolean, reduced: boolean, periodMs: number) {
	const [step, setStep] = useState(1);

	useEffect(() => {
		if (!active || reduced) return;
		const timer = setInterval(() => setStep((value) => value + 1), periodMs);
		return () => clearInterval(timer);
	}, [active, reduced, periodMs]);

	return reduced ? STILL_STEP : step;
}
