"use client";

import { m } from "framer-motion";

import { motionFast, motionSlow } from "@/components/motion/durations";

export const CURSOR_MOVE_S = 0.52;
export const CURSOR_PRESS_MS = 160;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;

export interface MockCursorState {
	x: number;
	y: number;
	visible: boolean;
	pressed: boolean;
	tick: number;
}

export const HIDDEN_CURSOR: MockCursorState = { x: 0, y: 0, visible: false, pressed: false, tick: 0 };

// The cursor is positioned in the container's own pixels, so a scaled ancestor doesn't shift it.
export function pointInside(container: HTMLElement, el: Element) {
	const c = container.getBoundingClientRect();
	const r = el.getBoundingClientRect();
	const scaleX = container.offsetWidth > 0 ? c.width / container.offsetWidth : 1;
	const scaleY = container.offsetHeight > 0 ? c.height / container.offsetHeight : 1;
	return { x: (r.left - c.left + r.width / 2) / scaleX, y: (r.top - c.top + r.height / 2) / scaleY };
}

export function MockCursor({ cursor }: { cursor: MockCursorState }) {
	return (
		<m.div
			aria-hidden
			className="pointer-events-none absolute top-0 left-0 z-20"
			initial={false}
			animate={{ x: cursor.x, y: cursor.y, opacity: cursor.visible ? 1 : 0 }}
			transition={{
				x: { duration: CURSOR_MOVE_S, ease: EASE_IN_OUT },
				y: { duration: CURSOR_MOVE_S, ease: EASE_IN_OUT },
				opacity: { duration: motionFast },
			}}
		>
			<m.span
				key={cursor.tick}
				className="absolute -top-4 -left-4 h-8 w-8 rounded-full border-2 border-primary-control"
				initial={{ scale: 0.4, opacity: cursor.tick === 0 ? 0 : 1 }}
				animate={{ scale: 1.7, opacity: 0 }}
				transition={{ duration: motionSlow, ease: EASE_OUT }}
			/>
			<m.span
				className="absolute -top-3.5 -left-3.5 h-7 w-7 rounded-full border-2 border-foreground/85 bg-foreground/15 shadow-md"
				animate={{ scale: cursor.pressed ? 0.78 : 1 }}
				transition={{ duration: motionFast, ease: EASE_OUT }}
			/>
		</m.div>
	);
}
