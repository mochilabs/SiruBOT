"use client";

import { m, useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

import { EASE_OUT_EXPO } from "./tokens";

export function CheckBoxIcon({ checked, className }: { checked: boolean; className?: string }) {
	const reduce = useReducedMotion();

	return (
		<m.span
			aria-hidden="true"
			className={cn(
				"inline-flex size-5 shrink-0 items-center justify-center rounded-[0.375rem] transition-colors duration-fast",
				checked ? "bg-primary-control text-primary-control-text" : "bg-input shadow-control-boundary",
				className,
			)}
			animate={{ scale: checked && !reduce ? [0.86, 1] : 1 }}
			transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
		>
			<svg
				viewBox="0 0 24 24"
				width={14}
				height={14}
				fill="none"
				stroke="currentColor"
				strokeWidth={3}
				strokeLinecap="round"
				strokeLinejoin="round"
				className="overflow-visible"
			>
				<m.path
					d="M20 6 9 17l-5-5"
					initial={false}
					animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
					transition={reduce ? { duration: 0 } : { duration: 0.3, ease: EASE_OUT_EXPO, delay: checked ? 0.06 : 0 }}
				/>
			</svg>
		</m.span>
	);
}
