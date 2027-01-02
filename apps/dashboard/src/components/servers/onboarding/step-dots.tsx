"use client";

import { useEffect, useRef } from "react";
import { animate, m, useMotionValue, useReducedMotion, useTransform } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

const DOT = 8;
const GAP = 8;
const ACTIVE = 24;
const LEADING = M3_SPRING.expressive.fastSpatial;
const TRAILING = M3_SPRING.expressive.slowSpatial;

function activeEdges(index: number) {
	const left = index * (DOT + GAP);
	return { left, right: left + ACTIVE };
}

/** The active pill's front edge springs ahead and the back edge catches up, so it stretches toward the next dot and settles. */
export function StepDots({ current, total }: { current: number; total: number }) {
	const reduce = useReducedMotion();
	const initial = activeEdges(current);
	const left = useMotionValue(initial.left);
	const right = useMotionValue(initial.right);
	const width = useTransform(() => right.get() - left.get());
	const previous = useRef(current);

	useEffect(() => {
		const forward = current >= previous.current;
		previous.current = current;
		const target = activeEdges(current);
		if (reduce) {
			left.set(target.left);
			right.set(target.right);
			return;
		}
		const leftEdge = animate(left, target.left, forward ? TRAILING : LEADING);
		const rightEdge = animate(right, target.right, forward ? LEADING : TRAILING);
		return () => {
			leftEdge.stop();
			rightEdge.stop();
		};
	}, [current, reduce, left, right]);

	return (
		<div role="img" aria-label={`${total}단계 중 ${current + 1}단계`} className="relative flex w-fit items-center gap-2">
			{Array.from({ length: total }, (_, index) => (
				<span
					key={index}
					aria-hidden
					className={cn(
						"h-2 rounded-full transition-[width,background-color] duration-fast",
						index === current ? "w-6" : "w-2",
						index < current ? "bg-primary/50" : index > current ? "bg-border-strong" : "bg-transparent",
					)}
				/>
			))}
			<m.span aria-hidden className="absolute top-0 left-0 h-2 rounded-full bg-primary" style={{ x: left, width }} />
		</div>
	);
}
