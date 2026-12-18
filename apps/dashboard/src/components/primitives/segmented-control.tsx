"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { m, useReducedMotion } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
	value: T;
	label: string;
	icon?: ReactNode;
}

interface SegmentedControlProps<T extends string> {
	label: string;
	value: T;
	options: readonly SegmentedOption<T>[];
	onChange: (value: T) => void;
	disabled?: boolean;
	size?: "sm" | "md";
	className?: string;
}

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const PREV_KEYS = new Set(["ArrowLeft", "ArrowUp"]);

export function SegmentedControl<T extends string>({ label, value, options, onChange, disabled, size = "md", className }: SegmentedControlProps<T>) {
	const groupRef = useRef<HTMLDivElement>(null);
	const buttons = useRef<(HTMLButtonElement | null)[]>([]);
	const reduce = useReducedMotion();
	const selectedIndex = options.findIndex((option) => option.value === value);
	const tabbableIndex = selectedIndex === -1 ? 0 : selectedIndex;
	const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

	useEffect(() => {
		const update = () => {
			const el = selectedIndex >= 0 ? buttons.current[selectedIndex] : null;
			if (!el || el.offsetWidth === 0) {
				setPill(null);
				return;
			}
			setPill((prev) => (prev && prev.left === el.offsetLeft && prev.width === el.offsetWidth ? prev : { left: el.offsetLeft, width: el.offsetWidth }));
		};

		update();

		const container = groupRef.current;
		if (!container || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(update);
		observer.observe(container);
		return () => observer.disconnect();
	}, [selectedIndex, options.length]);

	const moveTo = (index: number) => {
		const option = options[index];
		if (!option) return;
		buttons.current[index]?.focus();
		if (option.value !== value) onChange(option.value);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
		if (disabled) return;
		const last = options.length - 1;
		if (NEXT_KEYS.has(event.key)) moveTo(index === last ? 0 : index + 1);
		else if (PREV_KEYS.has(event.key)) moveTo(index === 0 ? last : index - 1);
		else if (event.key === "Home") moveTo(0);
		else if (event.key === "End") moveTo(last);
		else return;
		event.preventDefault();
	};

	return (
		<div
			ref={groupRef}
			role="radiogroup"
			aria-label={label}
			aria-disabled={disabled || undefined}
			data-slot="segmented-control"
			className={cn("relative inline-grid max-w-full auto-cols-[minmax(max-content,1fr)] grid-flow-col rounded-control bg-surface-2 p-0.5", disabled && "opacity-50", className)}
		>
			{pill && (
				<m.span
					aria-hidden
					className="pointer-events-none absolute inset-y-0.5 left-0 rounded-control bg-surface-3 shadow-sm"
					initial={false}
					animate={{ x: pill.left, width: pill.width }}
					transition={reduce ? { duration: 0 } : M3_SPRING.expressive.fastSpatial}
				/>
			)}
			{options.map((option, index) => {
				const active = index === selectedIndex;
				return (
					<button
						key={option.value}
						ref={(node) => {
							buttons.current[index] = node;
						}}
						type="button"
						role="radio"
						aria-checked={active}
						tabIndex={index === tabbableIndex ? 0 : -1}
						disabled={disabled}
						onClick={() => onChange(option.value)}
						onKeyDown={(event) => handleKeyDown(event, index)}
						className={cn(
							"relative z-10 inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-medium transition-control focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed pointer-coarse:min-h-11",
							size === "sm" ? "px-2.5 py-1 text-xs" : "px-2.5 py-1.5 text-sm sm:px-3.5",
							active
								? cn("font-semibold text-foreground", !pill && "bg-surface-3")
								: "text-muted-foreground hover:text-foreground",
						)}
					>
						{option.icon && (
							<span aria-hidden className="shrink-0">
								{option.icon}
							</span>
						)}
						<span className="truncate">{option.label}</span>
					</button>
				);
			})}
		</div>
	);
}
