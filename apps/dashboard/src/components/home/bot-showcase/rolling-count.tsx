"use client";

import { AnimatePresence, m } from "framer-motion";

import { SPATIAL } from "@/components/home/bot-showcase/motion";
import { cn } from "@/lib/utils";

export function RollingCount({ count, className }: { count: number; className?: string }) {
	return (
		<span className={cn("relative inline-flex justify-center overflow-hidden tabular-nums", className)}>
			<AnimatePresence initial={false} mode="popLayout">
				<m.span key={count} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={SPATIAL}>
					{count}
				</m.span>
			</AnimatePresence>
		</span>
	);
}
