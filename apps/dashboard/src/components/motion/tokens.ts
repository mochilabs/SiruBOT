import type { Transition } from "framer-motion";

/**
 * Material Design 3 Motion Physics System (Spatial vs Effects).
 * M3 specs use damping ratio (ζ) and stiffness (k) with mass = 1.
 * Framer Motion uses damping coefficient c = 2 * ζ * sqrt(k).
 */
export const M3_SPRING = {
	expressive: {
		fastSpatial: { type: "spring", stiffness: 800, damping: 34, mass: 1 },
		defaultSpatial: { type: "spring", stiffness: 380, damping: 31.2, mass: 1 },
		slowSpatial: { type: "spring", stiffness: 200, damping: 22.6, mass: 1 },
		fastEffects: { type: "spring", stiffness: 3800, damping: 123.3, mass: 1 },
		defaultEffects: { type: "spring", stiffness: 1600, damping: 80, mass: 1 },
		slowEffects: { type: "spring", stiffness: 800, damping: 56.6, mass: 1 },
	},
	standard: {
		fastSpatial: { type: "spring", stiffness: 1400, damping: 67.4, mass: 1 },
		defaultSpatial: { type: "spring", stiffness: 700, damping: 47.6, mass: 1 },
		slowSpatial: { type: "spring", stiffness: 300, damping: 31.2, mass: 1 },
		fastEffects: { type: "spring", stiffness: 3800, damping: 123.3, mass: 1 },
		defaultEffects: { type: "spring", stiffness: 1600, damping: 80, mass: 1 },
		slowEffects: { type: "spring", stiffness: 800, damping: 56.6, mass: 1 },
	},
} as const satisfies Record<string, Record<string, Transition>>;

export const M3_EASE = {
	spatialFast: [0.42, 1.67, 0.21, 0.9] as [number, number, number, number],
	spatialDefault: [0.38, 1.21, 0.22, 1] as [number, number, number, number],
	spatialSlow: [0.39, 1.29, 0.35, 0.98] as [number, number, number, number],
	effectsFast: [0.31, 0.94, 0.34, 1] as [number, number, number, number],
	effectsDefault: [0.34, 0.8, 0.34, 1] as [number, number, number, number],
	effectsSlow: [0.34, 0.88, 0.34, 1] as [number, number, number, number],
};

export const SPRING_SNAPPY = M3_SPRING.expressive.fastSpatial;
export const SPRING_SNAPPY_SOFT = M3_SPRING.expressive.defaultSpatial;
export const EASE_OUT_EXPO: [number, number, number, number] = M3_EASE.effectsDefault;
