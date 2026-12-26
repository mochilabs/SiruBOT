"use client";

import { useEffect, useState } from "react";
import { m, useReducedMotion } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";

export interface SidebarIndicator {
	top: number;
	left: number;
	width: number;
	height: number;
}

export function useSidebarIndicator<T>(
	items: readonly T[],
	activeIndex: number,
	getItemEl: (index: number) => HTMLElement | null,
): SidebarIndicator | null {
	const [indicator, setIndicator] = useState<SidebarIndicator | null>(null);

	useEffect(() => {
		const el = activeIndex >= 0 ? getItemEl(activeIndex) : null;

		if (!el) {
			setIndicator(null);
			return;
		}

		const update = () => {
			setIndicator({
				top: el.offsetTop,
				left: el.offsetLeft,
				width: el.offsetWidth,
				height: el.offsetHeight,
			});
		};

		update();

		const observer = new ResizeObserver(update);
		observer.observe(el);
		if (el.parentElement) observer.observe(el.parentElement);
		// Expanding a group above the item moves it without resizing its parent; the offset container does resize.
		if (el.offsetParent && el.offsetParent !== el.parentElement) observer.observe(el.offsetParent);

		return () => observer.disconnect();
	}, [items, activeIndex, getItemEl]);

	return indicator;
}

export function SidebarIndicatorOverlay({ indicator }: { indicator: SidebarIndicator | null }) {
	const reduce = useReducedMotion();
	if (!indicator) return null;
	return (
		<m.div
			className="absolute rounded-menu bg-accent z-0"
			initial={false}
			animate={{
				top: indicator.top,
				left: indicator.left,
				width: indicator.width,
				height: indicator.height,
			}}
			transition={reduce ? { duration: 0 } : M3_SPRING.expressive.defaultSpatial}
		/>
	);
}
