"use client";

import type { ReactNode } from "react";

import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";

export function VariantBar<T extends string>({ label, value, options, onChange, children }: { label: string; value: T; options: readonly SegmentedOption<T>[]; onChange: (value: T) => void; children?: ReactNode }) {
	return (
		<div className="pointer-events-none fixed inset-x-0 bottom-(--float-bottom) z-(--z-overlay) flex justify-center px-4 md:bottom-6">
			<div className="pointer-events-auto glass-chrome flex items-center gap-1 rounded-control p-1 shadow-lg">
				<SegmentedControl label={label} value={value} options={options} onChange={onChange} size="sm" />
				{children}
			</div>
		</div>
	);
}
