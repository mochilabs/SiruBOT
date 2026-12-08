"use client";

import type { ComponentType, ReactNode } from "react";
import { X } from "lucide-react";

import { EmptyState } from "@/components/primitives/empty-state";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

import { FeatureSection } from "./feature-layout";

// Shared pieces for list-type feature screens (items the user adds, edits and removes).
// Every list screen is FeaturePage → optional settings sections → CollectionSection, with the add
// flow in CollectionAddPanel opened from the header action.

export function CollectionSection({
	title,
	count,
	action,
	footer,
	children,
}: {
	title: string;
	count?: string;
	action?: ReactNode;
	footer?: ReactNode;
	children: ReactNode;
}) {
	return (
		<FeatureSection
			title={title}
			titleSuffix={count && <span className="ml-1.5 text-sm font-medium tabular-nums text-muted-foreground">{count}</span>}
			action={action}
		>
			{children}
			{footer && <p className="text-xs text-muted-foreground/70">{footer}</p>}
		</FeatureSection>
	);
}

export function CollectionList({ layout = "rows", children }: { layout?: "rows" | "grid"; children: ReactNode }) {
	return (
		<ul className={layout === "grid" ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" : "-mt-3 divide-y divide-border-subtle"}>
			{children}
		</ul>
	);
}

export function CollectionRow({
	leading,
	title,
	badges,
	meta,
	actions,
	children,
	className,
}: {
	leading?: ReactNode;
	title: ReactNode;
	badges?: ReactNode;
	meta?: ReactNode;
	actions?: ReactNode;
	children?: ReactNode;
	className?: string;
}) {
	return (
		<li className={cn("flex flex-col gap-3 py-3.5", className)}>
			<div className="flex items-start gap-3">
				{leading && <div className="shrink-0">{leading}</div>}
				<div className="min-w-0 flex-1 space-y-1">
					<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
						<span className="min-w-0 break-words text-base font-semibold text-foreground">{title}</span>
						{badges}
					</div>
					{meta && <div className="text-xs text-muted-foreground/70">{meta}</div>}
				</div>
				{actions && <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">{actions}</div>}
			</div>
			{children}
		</li>
	);
}

export function CollectionEmpty({
	icon,
	title,
	description,
	action,
}: {
	icon: ComponentType<{ className?: string }>;
	title: string;
	description?: ReactNode;
	action?: ReactNode;
}) {
	return <EmptyState size="sm" icon={icon} title={title} description={description} action={action} />;
}

export function CollectionAddPanel({
	open,
	onOpenChange,
	title,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	children: ReactNode;
}) {
	const isDesktop = useMediaQuery("(min-width: 640px)");

	if (isDesktop) {
		if (!open) return null;
		return (
			<FeatureSection
				title={title}
				action={<Button variant="ghost" size="sm" icon={<X size={14} />} aria-label={`${title} 닫기`} onClick={() => onOpenChange(false)} />}
			>
				{children}
			</FeatureSection>
		);
	}

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent side="bottom" className="gap-0 overflow-hidden rounded-t-dialog data-[side=bottom]:h-[85dvh]">
				<SheetHeader className="px-4 pt-5 pb-3">
					<SheetTitle>{title}</SheetTitle>
				</SheetHeader>
				<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
					{open && children}
				</div>
			</SheetContent>
		</Sheet>
	);
}
