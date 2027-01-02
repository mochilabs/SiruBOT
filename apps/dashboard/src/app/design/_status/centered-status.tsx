import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface CenteredStatusProps {
	title: string;
	description?: ReactNode;
	visual?: ReactNode;
	actions?: ReactNode;
	footer?: ReactNode;
	className?: string;
}

// Draft for the centered status layout shared by login, 404 and 500.
export function CenteredStatus({ title, description, visual, actions, footer, className }: CenteredStatusProps) {
	return (
		<main className={cn("mx-auto flex min-h-[calc(100svh-var(--navbar-h))] w-full max-w-xl flex-col items-center justify-center gap-8 px-4 py-12 text-center sm:px-6", className)}>
			{visual}
			<div className="space-y-3">
				<h1 className="break-keep text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl">{title}</h1>
				{description && <div className="mx-auto max-w-md break-keep text-base font-medium leading-relaxed text-muted-foreground">{description}</div>}
			</div>
			{actions && <div className="flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">{actions}</div>}
			{footer}
		</main>
	);
}

export function QuickLinks({ title, links }: { title: string; links: readonly { href: string; label: string; icon: ReactNode }[] }) {
	return (
		<nav aria-label={title} className="flex w-full flex-col items-center gap-3 border-t border-border-subtle pt-6">
			<p className="text-xs text-muted-foreground">{title}</p>
			<ul className="flex flex-wrap justify-center gap-2">
				{links.map((link) => (
					<li key={link.href}>
						<a
							href={link.href}
							className="flex min-h-10 items-center gap-2 rounded-control bg-surface-2 px-3.5 text-sm font-medium text-foreground transition-colors duration-fast hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
						>
							<span className="text-muted-foreground">{link.icon}</span>
							{link.label}
						</a>
					</li>
				))}
			</ul>
		</nav>
	);
}
