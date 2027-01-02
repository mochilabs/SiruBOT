import { useId } from "react";

import { cn } from "@/lib/utils";

interface PageSectionProps {
	title: React.ReactNode;
	count?: number;
	action?: React.ReactNode;
	className?: string;
	children: React.ReactNode;
}

export function PageSection({ title, count, action, className, children }: PageSectionProps) {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId} className={cn("space-y-4", className)}>
			<div className="flex flex-wrap items-baseline justify-between gap-3">
				<h2 id={headingId} className="text-lg font-semibold text-foreground">
					{title}
					{count !== undefined && (
						<span className="ml-2 text-sm font-medium text-muted-foreground tabular-nums">{count.toLocaleString("ko-KR")}</span>
					)}
				</h2>
				{action}
			</div>
			{children}
		</section>
	);
}
