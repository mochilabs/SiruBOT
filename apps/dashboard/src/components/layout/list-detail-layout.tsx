import { cn } from "@/lib/utils";

/**
 * Width where list and detail sit side by side. A list-detail nested next to another
 * navigation pane (the server sidebar) splits at large, so each pane keeps M3 pane widths.
 */
type SplitAt = "expanded" | "large";

const SPLIT_CLASSES: Record<SplitAt, { grid: string; list: string; compactHidden: string }> = {
	expanded: {
		grid: "expanded:grid-cols-[var(--pane-list)_minmax(0,1fr)]",
		list: "expanded:sticky expanded:top-(--pane-sticky-top) expanded:max-h-(--pane-max-h) expanded:self-start expanded:overflow-y-auto",
		compactHidden: "max-expanded:hidden",
	},
	large: {
		grid: "large:grid-cols-[var(--pane-list)_minmax(0,1fr)]",
		list: "large:sticky large:top-(--pane-sticky-top) large:max-h-(--pane-max-h) large:self-start large:overflow-y-auto",
		compactHidden: "max-large:hidden",
	},
};

interface ListDetailLayoutProps {
	list: React.ReactNode;
	detail: React.ReactNode;
	compactView?: "list" | "detail" | "both";
	splitAt?: SplitAt;
	listLabel?: string;
	/** Keeps the list in view while the detail scrolls. Off for a list that should scroll away with the page. */
	stickyList?: boolean;
	/** Keeps the detail in view and scrolls it inside, for a detail shorter in page terms than a long list. */
	stickyDetail?: boolean;
	support?: React.ReactNode;
	supportActive?: boolean;
	className?: string;
}

export function ListDetailLayout({ list, detail, compactView = "both", splitAt = "expanded", listLabel, stickyList = true, stickyDetail = false, support, supportActive = true, className }: ListDetailLayoutProps) {
	const split = SPLIT_CLASSES[splitAt];
	return (
		<div className={cn(
				"grid gap-(--pane-gap)",
				split.grid,
				support && supportActive && "xlarge:grid-cols-[var(--pane-list)_minmax(0,1fr)_var(--pane-support)]",
				className,
			)}>
			<aside aria-label={listLabel} className={cn("min-w-0", stickyList && split.list, compactView === "detail" && split.compactHidden)}>
				{list}
			</aside>
			<div className={cn("min-w-0", stickyDetail && split.list, compactView === "list" && split.compactHidden)}>{detail}</div>
			{support && (
				<aside
					className={cn(
						"hidden min-w-0",
						supportActive && "xlarge:sticky xlarge:top-(--pane-sticky-top) xlarge:block xlarge:max-h-(--pane-max-h) xlarge:self-start xlarge:overflow-y-auto",
					)}
				>
					{support}
				</aside>
			)}
		</div>
	);
}
