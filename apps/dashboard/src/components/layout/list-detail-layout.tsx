import { cn } from "@/lib/utils";

/**
 * Width where list and detail sit side by side. A list-detail nested next to another
 * navigation pane (the server sidebar) splits at large, so each pane keeps M3 pane widths.
 */
type SplitAt = "expanded" | "large";

const SPLIT_CLASSES: Record<SplitAt, { grid: string; compactHidden: string }> = {
	expanded: {
		grid: "expanded:grid-cols-[var(--pane-list)_minmax(0,1fr)]",
		compactHidden: "max-expanded:hidden",
	},
	large: {
		grid: "large:grid-cols-[var(--pane-list)_minmax(0,1fr)]",
		compactHidden: "max-large:hidden",
	},
};

interface ListDetailLayoutProps {
	list: React.ReactNode;
	detail: React.ReactNode;
	compactView?: "list" | "detail" | "both";
	splitAt?: SplitAt;
	listLabel?: string;
	support?: React.ReactNode;
	supportActive?: boolean;
	className?: string;
}

export function ListDetailLayout({ list, detail, compactView = "both", splitAt = "expanded", listLabel, support, supportActive = true, className }: ListDetailLayoutProps) {
	const split = SPLIT_CLASSES[splitAt];
	return (
		<div className={cn(
				"grid gap-(--pane-gap)",
				split.grid,
				support && supportActive && "xlarge:grid-cols-[var(--pane-list)_minmax(0,1fr)_var(--pane-support)]",
				className,
			)}>
			<aside aria-label={listLabel} className={cn("min-w-0", compactView === "detail" && split.compactHidden)}>
				{list}
			</aside>
			<div className={cn("min-w-0", compactView === "list" && split.compactHidden)}>{detail}</div>
			{support && (
				<aside className={cn("hidden min-w-0", supportActive && "xlarge:block")}>
					{support}
				</aside>
			)}
		</div>
	);
}
