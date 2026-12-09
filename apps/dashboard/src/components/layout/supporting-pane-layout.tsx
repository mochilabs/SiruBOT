import { cn } from "@/lib/utils";

interface SupportingPaneLayoutProps {
	main: React.ReactNode;
	support: React.ReactNode;
	supportLabel?: string;
	stickySupport?: boolean;
	className?: string;
}

export function SupportingPaneLayout({ main, support, supportLabel, stickySupport = false, className }: SupportingPaneLayoutProps) {
	return (
		<div className={cn("grid gap-(--pane-gap) expanded:grid-cols-[minmax(0,1fr)_var(--pane-support)]", className)}>
			<div className="min-w-0">{main}</div>
			<aside
				aria-label={supportLabel}
				className={cn(
					"min-w-0",
					stickySupport &&
						"expanded:sticky expanded:top-(--pane-sticky-top) expanded:max-h-[calc(100svh-var(--pane-sticky-top)-1rem)] expanded:self-start expanded:overflow-y-auto",
				)}
			>
				{support}
			</aside>
		</div>
	);
}
