"use client";

import { createContext, type ReactNode, type RefObject, useContext, useEffect, useId, useRef, useState } from "react";
import { PowerOff } from "lucide-react";

import { ExpandChevron } from "@/components/motion/form-icons";
import { cn } from "@/lib/utils";

const AdvancedCounterContext = createContext<RefObject<number> | null>(null);
const InsideAdvancedContext = createContext(false);

const SECTION_CARD_CLASS = "flex flex-col rounded-card bg-card p-4 shadow-sm sm:p-5";

export const PREVIEW_BOX_CLASS = "rounded-card bg-surface-2 p-4";

export function FeatureOffNotice({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
	return (
		<div role="status" className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-control bg-surface-2 px-3 py-2.5 text-sm text-muted-foreground", className)}>
			<div className="flex min-w-0 flex-1 items-start gap-2">
				<PowerOff size={16} aria-hidden className="mt-0.5 shrink-0" />
				<span className="min-w-0 flex-1">{children}</span>
			</div>
			{action && <div className="shrink-0">{action}</div>}
		</div>
	);
}

export function FeatureScreen({ children }: { children: ReactNode }) {
	const counter = useRef(0);
	return <AdvancedCounterContext.Provider value={counter}>{children}</AdvancedCounterContext.Provider>;
}

export function FeatureSection({ title, titleSuffix, action, children, className }: { title: string; titleSuffix?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
	// Inside FeatureAdvanced the outer card already frames the content, so nested sections stay flat.
	const nested = useContext(InsideAdvancedContext);
	return (
		<section data-feature-section className={cn(nested ? "flex flex-col py-2" : SECTION_CARD_CLASS, "gap-4", className)}>
			<div className="flex min-h-6 items-center gap-3">
				<h3 className="shrink-0 text-base font-bold text-foreground">
					{title}
					{titleSuffix}
				</h3>
				<span aria-hidden className="h-px min-w-4 flex-1 bg-border" />
				{action && <div className="shrink-0">{action}</div>}
			</div>
			{children}
		</section>
	);
}

function registerAdvanced(counter: RefObject<number>): () => void {
	counter.current += 1;
	if (counter.current > 1 && process.env.NODE_ENV !== "production") {
		console.error("FeatureAdvanced는 한 화면에 하나만 둘 수 있어요.");
	}
	return () => {
		counter.current -= 1;
	};
}

function useSingleAdvancedGuard() {
	const counter = useContext(AdvancedCounterContext);
	useEffect(() => (counter ? registerAdvanced(counter) : undefined), [counter]);
}

export function FeatureAdvanced({ children, summary }: { children: ReactNode; summary?: string }) {
	const [open, setOpen] = useState(false);
	const bodyId = useId();
	useSingleAdvancedGuard();

	return (
		<section data-feature-section className={cn(SECTION_CARD_CLASS, "py-1 sm:py-1.5")}>
			<h3>
				<button
					type="button"
					aria-expanded={open}
					aria-controls={bodyId}
					onClick={() => setOpen((prev) => !prev)}
					className="group flex min-h-12 w-full items-center gap-3 rounded-control py-3 text-left transition-colors duration-fast focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
				>
					<span className="shrink-0 text-sm font-semibold text-foreground">고급</span>
					{summary ? <span className="min-w-0 flex-1 truncate text-right text-xs font-medium text-muted-foreground sm:text-sm">{summary}</span> : <span className="flex-1" />}
					<ExpandChevron open={open} className="shrink-0 text-muted-foreground transition-colors duration-fast group-hover:text-foreground" />
				</button>
			</h3>
			<div id={bodyId} hidden={!open} className="flex flex-col gap-4 pb-2">
				<InsideAdvancedContext.Provider value={true}>{children}</InsideAdvancedContext.Provider>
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
