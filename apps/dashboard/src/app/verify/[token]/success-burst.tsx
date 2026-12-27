"use client";

import type { ReactNode } from "react";
import { m, useReducedMotion } from "framer-motion";

import { M3_EASE, M3_SPRING } from "@/components/motion/tokens";

const POINTS = 72;

/** Both outlines have the same number of points, so one can melt into the other. */
function wavyCircle(radius: number, lobes: number, depth: number): string {
	const points = Array.from({ length: POINTS }, (_, index) => {
		const angle = (index / POINTS) * Math.PI * 2;
		const reach = radius * (1 - depth + depth * Math.cos(angle * lobes));
		return `${(reach * Math.sin(angle)).toFixed(2)} ${(-reach * Math.cos(angle)).toFixed(2)}`;
	});
	return `M ${points.join(" L ")} Z`;
}

const CIRCLE = wavyCircle(24, 9, 0);
const COOKIE = wavyCircle(32, 9, 0.07);
const CHECK = "M -13 1 L -4 10 L 14 -10";

const POP = { land: 0.16, check: 0.3, thump: 0.56, text: 0.42 };
/** The pieces fly out in a ring, near and far in turn, so they do not read as a clock face. */
const PIECES = Array.from({ length: 12 }, (_, index) => {
	const angle = ((index + 0.5) / 12) * Math.PI * 2;
	const far = index % 2 === 0;
	return { angle, reach: far ? 64 : 50, pill: far, accent: index % 3 === 0, delay: POP.land + (index % 4) * 0.025 };
});

/** Plays once: a circle pops in and melts into a cookie, the check draws itself, and pieces fly off. */
export function SuccessBurst({ accent }: { accent: string }) {
	const still = useReducedMotion();
	const initial = <T,>(value: T): T | false => (still ? false : value);

	return (
		<svg aria-hidden viewBox="-40 -40 80 80" className="size-24 overflow-visible text-success">
			{!still && (
				<>
					<m.circle
						r={30}
						fill="none"
						stroke="currentColor"
						initial={{ scale: 0.7, opacity: 0, strokeWidth: 9 }}
						animate={{ scale: 2, opacity: [0, 0.55, 0], strokeWidth: 0 }}
						transition={{ duration: 0.7, delay: POP.land, ease: M3_EASE.effectsDefault }}
					/>
					{PIECES.map(({ angle, reach, pill, accent: tinted, delay }) => (
						<g key={angle} transform={`rotate(${(angle * 180) / Math.PI})`}>
							<m.rect
								x={pill ? -5.5 : -3}
								y={-3}
								width={pill ? 11 : 6}
								height={6}
								rx={3}
								fill={tinted ? accent : "currentColor"}
								initial={{ x: 20, scale: 0, opacity: 1 }}
								animate={{ x: reach, scale: [0, 1.15, 0], opacity: [1, 1, 0] }}
								transition={{ duration: 0.75, delay, ease: M3_EASE.effectsDefault }}
							/>
						</g>
					))}
				</>
			)}
			<m.g initial={initial({ scale: 1 })} animate={{ scale: still ? 1 : [1, 1.1, 1] }} transition={{ duration: 0.32, delay: POP.thump, ease: M3_EASE.effectsDefault }}>
				<m.path
					fill="currentColor"
					initial={initial({ d: CIRCLE, scale: 0, rotate: -140 })}
					animate={{ d: COOKIE, scale: 1, rotate: 0 }}
					transition={{ scale: M3_SPRING.expressive.fastSpatial, rotate: M3_SPRING.expressive.slowSpatial, d: { ...M3_SPRING.expressive.defaultSpatial, delay: 0.1 } }}
				/>
				<m.path
					d={CHECK}
					fill="none"
					stroke="var(--card)"
					strokeWidth={6.5}
					strokeLinecap="round"
					strokeLinejoin="round"
					initial={initial({ pathLength: 0, opacity: 0 })}
					animate={{ pathLength: 1, opacity: 1 }}
					transition={{ pathLength: { duration: 0.34, delay: POP.check, ease: M3_EASE.effectsDefault }, opacity: { duration: 0.01, delay: POP.check } }}
				/>
			</m.g>
		</svg>
	);
}

/** Content that rises in after the check, each `order` a beat later. */
export function AfterBurst({ order, children, className }: { order: number; children: ReactNode; className?: string }) {
	const still = useReducedMotion();
	const delay = POP.text + order * 0.08;
	return (
		<m.div
			className={className}
			initial={still ? false : { opacity: 0, y: 14 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ y: { ...M3_SPRING.expressive.defaultSpatial, delay }, opacity: { ...M3_SPRING.expressive.slowEffects, delay } }}
		>
			{children}
		</m.div>
	);
}
