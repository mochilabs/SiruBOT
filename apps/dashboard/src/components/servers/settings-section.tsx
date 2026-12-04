"use client";

import { type ReactNode, useId, useState } from "react";

import { ExpandChevron } from "@/components/motion/form-icons";

interface SettingsSectionProps {
	title: string;
	summary?: ReactNode;
	defaultOpen?: boolean;
	children: ReactNode;
}

export function SettingsSection({ title, summary, defaultOpen = false, children }: SettingsSectionProps) {
	const [open, setOpen] = useState(defaultOpen);
	const bodyId = useId();

	return (
		<section className="border-t border-border first:border-t-0">
			<h3>
				<button
					type="button"
					aria-expanded={open}
					aria-controls={bodyId}
					onClick={() => setOpen((prev) => !prev)}
					className="group flex min-h-12 w-full items-center gap-3 rounded-control py-3 text-left transition-colors duration-fast focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
				>
					<span className="shrink-0 text-sm font-bold text-foreground">{title}</span>
					{summary && <span className="min-w-0 flex-1 truncate text-right text-xs font-medium text-muted-foreground sm:text-sm">{summary}</span>}
					{!summary && <span className="flex-1" />}
					<ExpandChevron open={open} className="shrink-0 text-muted-foreground transition-colors duration-fast group-hover:text-foreground" />
				</button>
			</h3>
			<div id={bodyId} hidden={!open} className="space-y-5 pb-5">
				{children}
			</div>
		</section>
	);
}

export function SettingsToggleRow({ title, description, control, extra }: { title: string; description?: ReactNode; control: ReactNode; extra?: ReactNode }) {
	return (
		<div className="flex items-start justify-between gap-4">
			<div className="min-w-0 space-y-0.5">
				<p className="flex items-center gap-2 text-sm font-semibold text-foreground">
					{title}
					{extra}
				</p>
				{description && <p className="text-xs text-muted-foreground sm:text-sm">{description}</p>}
			</div>
			<div className="shrink-0 pt-0.5">{control}</div>
		</div>
	);
}
