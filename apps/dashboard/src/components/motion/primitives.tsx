"use client";

import { type AriaRole, type CSSProperties, type ReactNode, useEffect } from "react";
import { animate, AnimatePresence, m, useAnimate, useMotionValue, useReducedMotion, useTransform } from "framer-motion";

import { cn } from "@/lib/utils";

import { motionSpatialFast } from "./durations";
import { M3_SPRING } from "./tokens";

const SPRING = M3_SPRING.expressive;
const INSTANT = { duration: 0 } as const;

type Origin = "top" | "top-left" | "top-right" | "bottom" | "left" | "right" | "center";

/** Attributes the motion wrappers pass straight to their element, for ARIA wiring and positioning. */
type PassThrough = { id?: string; role?: AriaRole; "aria-label"?: string; "aria-labelledby"?: string; style?: CSSProperties };

const ORIGIN_OFFSET: Record<Origin, { x?: number; y?: number; transformOrigin: string }> = {
	top: { y: -6, transformOrigin: "top" },
	"top-left": { y: -6, transformOrigin: "top left" },
	"top-right": { y: -6, transformOrigin: "top right" },
	bottom: { y: 6, transformOrigin: "bottom" },
	left: { x: -6, transformOrigin: "left" },
	right: { x: 6, transformOrigin: "right" },
	center: { transformOrigin: "center" },
};

/** Menus, popovers and floating buttons: scale up from the edge they grow out of. */
export function PopIn({ show, origin = "top", className, style, children, ...rest }: PassThrough & { show: boolean; origin?: Origin; className?: string; children: ReactNode }) {
	const reduce = useReducedMotion();
	const { transformOrigin, ...offset } = ORIGIN_OFFSET[origin];
	const hidden = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95, ...offset };

	return (
		<AnimatePresence>
			{show && (
				<m.div
					{...rest}
					className={className}
					style={{ ...style, transformOrigin }}
					initial={hidden}
					animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
					exit={{ ...hidden, transition: { default: SPRING.fastEffects } }}
					transition={reduce ? INSTANT : { default: SPRING.fastSpatial, opacity: SPRING.fastEffects }}
				>
					{children}
				</m.div>
			)}
		</AnimatePresence>
	);
}

/** Expand to the content's natural height. Height moves on the spatial spring, content fades on effects. */
export function Collapse({ open, as = "div", className, children, ...rest }: PassThrough & { open: boolean; as?: "div" | "span"; className?: string; children: ReactNode }) {
	const reduce = useReducedMotion();
	const Tag = as === "span" ? m.span : m.div;
	const closed = reduce ? { opacity: 0 } : { height: 0, opacity: 0 };

	return (
		<AnimatePresence initial={false}>
			{open && (
				<Tag
					{...rest}
					className={cn("overflow-hidden", as === "span" && "block", className)}
					initial={closed}
					animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
					exit={closed}
					transition={reduce ? INSTANT : { height: SPRING.defaultSpatial, opacity: SPRING.defaultEffects }}
				>
					{children}
				</Tag>
			)}
		</AnimatePresence>
	);
}

/** Replace one piece of content with another in the same spot: the old one leaves upward, the new one rises in. */
export function Swap({ swapKey, direction = "up", className, children }: { swapKey: string | number; direction?: "up" | "down"; className?: string; children: ReactNode }) {
	const reduce = useReducedMotion();
	const shift = direction === "up" ? 1 : -1;

	return (
		<span className={cn("inline-grid overflow-hidden align-bottom", className)}>
			<AnimatePresence initial={false}>
				<m.span
					key={swapKey}
					className="[grid-area:1/1]"
					initial={reduce ? { opacity: 0 } : { opacity: 0, y: `${60 * shift}%` }}
					animate={{ opacity: 1, y: "0%" }}
					exit={reduce ? { opacity: 0 } : { opacity: 0, y: `${-60 * shift}%` }}
					transition={reduce ? INSTANT : { y: SPRING.defaultSpatial, opacity: SPRING.fastEffects }}
				>
					{children}
				</m.span>
			</AnimatePresence>
		</span>
	);
}

export type SlideDirection = 1 | -1;

const SLIDE_VARIANTS = {
	enter: (direction: SlideDirection) => ({ x: `${100 * direction}%`, opacity: 0 }),
	center: { x: "0%", opacity: 1 },
	exit: (direction: SlideDirection) => ({ x: `${-100 * direction}%`, opacity: 0 }),
};

/** Step-to-step carousel: 1 brings the next step in from the right, -1 from the left. */
export function SlideSwap({ slideKey, direction, className, children }: { slideKey: string | number; direction: SlideDirection; className?: string; children: ReactNode }) {
	const reduce = useReducedMotion();

	return (
		<div className={cn("grid overflow-x-clip", className)}>
			{/* custom on AnimatePresence lets the leaving step read the latest direction, not the one it entered with. */}
			<AnimatePresence initial={false} custom={direction}>
				<m.div
					key={slideKey}
					custom={direction}
					className="min-w-0 [grid-area:1/1]"
					variants={reduce ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } } : SLIDE_VARIANTS}
					initial="enter"
					animate="center"
					exit="exit"
					transition={reduce ? INSTANT : { x: SPRING.defaultSpatial, opacity: SPRING.fastEffects }}
				>
					{children}
				</m.div>
			</AnimatePresence>
		</div>
	);
}

const STAGGER_STEP = 0.04;
const STAGGER_CAP = 8;

/** List rows that rise in one after another on mount. Delay stops growing after a few rows so long lists still land quickly. */
export function StaggerItem({ index, as = "div", className, children }: { index: number; as?: "div" | "li"; className?: string; children: ReactNode }) {
	const reduce = useReducedMotion();
	const Tag = as === "li" ? m.li : m.div;
	const delay = Math.min(index, STAGGER_CAP) * STAGGER_STEP;

	return (
		<Tag
			className={className}
			initial={reduce ? false : { opacity: 0, y: 8 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ y: { ...SPRING.defaultSpatial, delay }, opacity: { ...SPRING.defaultEffects, delay } }}
		>
			{children}
		</Tag>
	);
}

/** A number that glides to its new value. Uses the effects spring so it never counts past the target. */
export function NumberRoll({ value, format = (n) => Math.round(n).toLocaleString("ko-KR"), className }: { value: number; format?: (value: number) => string; className?: string }) {
	const reduce = useReducedMotion();
	const motionValue = useMotionValue(value);
	const text = useTransform(motionValue, format);

	useEffect(() => {
		if (reduce) {
			motionValue.set(value);
			return;
		}
		const controls = animate(motionValue, value, SPRING.slowEffects);
		return () => controls.stop();
	}, [motionValue, reduce, value]);

	return <m.span className={cn("tabular-nums", className)}>{text}</m.span>;
}

const SHAKE_X = [0, -6, 6, -4, 4, -2, 0];

/** Nudge sideways each time `trigger` goes up, for a rejected input or a failed action. Reduced motion skips it. */
export function Shake({ trigger, className, children }: { trigger: number; className?: string; children: ReactNode }) {
	const reduce = useReducedMotion();
	const [scope, run] = useAnimate<HTMLDivElement>();

	useEffect(() => {
		if (trigger === 0 || reduce) return;
		run(scope.current, { x: SHAKE_X }, { duration: motionSpatialFast, ease: "easeOut" });
	}, [trigger, reduce, run, scope]);

	return (
		<div ref={scope} className={className}>
			{children}
		</div>
	);
}
