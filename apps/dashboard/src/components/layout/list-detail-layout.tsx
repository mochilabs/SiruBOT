import { cn } from "@/lib/utils";

interface ListDetailLayoutProps {
	list: React.ReactNode;
	detail: React.ReactNode;
	compactView?: "list" | "detail" | "both";
	listLabel?: string;
	support?: React.ReactNode;
	supportActive?: boolean;
	className?: string;
}

export function ListDetailLayout({ list, detail, compactView = "both", listLabel, support, supportActive = true, className }: ListDetailLayoutProps) {
	return (
		<div className={cn(
				"grid gap-(--pane-gap) expanded:grid-cols-[var(--pane-list)_minmax(0,1fr)]",
				support && supportActive && "xlarge:grid-cols-[var(--pane-list)_minmax(0,1fr)_var(--pane-support)]",
				className,
			)}>
			<aside
				aria-label={listLabel}
				className={cn(
					"min-w-0 expanded:sticky expanded:top-(--pane-sticky-top) expanded:max-h-[calc(100svh-var(--pane-sticky-top)-1rem)] expanded:self-start expanded:overflow-y-auto",
					compactView === "detail" && "max-expanded:hidden",
				)}
			>
				{list}
			</aside>
			<div className={cn("min-w-0", compactView === "list" && "max-expanded:hidden")}>{detail}</div>
			{support && (
				<aside
					className={cn(
						"hidden min-w-0",
						supportActive && "xlarge:sticky xlarge:top-(--pane-sticky-top) xlarge:block xlarge:max-h-[calc(100svh-var(--pane-sticky-top)-1rem)] xlarge:self-start xlarge:overflow-y-auto",
					)}
				>
					{support}
				</aside>
			)}
		</div>
	);
}
