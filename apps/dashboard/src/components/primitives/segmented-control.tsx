"use client";

import { type KeyboardEvent, type ReactNode, useRef } from "react";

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
	const buttons = useRef<(HTMLButtonElement | null)[]>([]);
	const selectedIndex = options.findIndex((option) => option.value === value);
	const tabbableIndex = selectedIndex === -1 ? 0 : selectedIndex;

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
			role="radiogroup"
			aria-label={label}
			aria-disabled={disabled || undefined}
			data-slot="segmented-control"
			className={cn("inline-grid max-w-full auto-cols-[minmax(max-content,1fr)] grid-flow-col rounded-control bg-surface-2 p-0.5", disabled && "opacity-50", className)}
		>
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
							"inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-medium transition-control duration-fast focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed pointer-coarse:min-h-11",
							size === "sm" ? "px-2.5 py-1 text-xs" : "px-2.5 py-1.5 text-sm sm:px-3.5",
							active ? "bg-surface-3 font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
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
