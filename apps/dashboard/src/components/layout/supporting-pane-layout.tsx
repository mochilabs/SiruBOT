import { cn } from "@/lib/utils";

interface SupportingPaneLayoutProps {
	main: React.ReactNode;
	support: React.ReactNode;
	supportLabel?: string;
	className?: string;
}

export function SupportingPaneLayout({ main, support, supportLabel, className }: SupportingPaneLayoutProps) {
	return (
		<div className={cn("grid gap-(--pane-gap) expanded:grid-cols-[minmax(0,1fr)_var(--pane-support)]", className)}>
			<div className="min-w-0">{main}</div>
			<aside aria-label={supportLabel} className="min-w-0">
				{support}
			</aside>
		</div>
	);
}
