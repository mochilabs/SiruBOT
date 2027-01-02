"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";
import type { RecentCommit } from "@/lib/commit-activity";

const VISIBLE = 3;
const ROTATE_MS = 2800;

export function CommitTicker({ commits }: { commits: RecentCommit[] }) {
	const reduceMotion = useReducedMotion();
	const [start, setStart] = useState(0);
	const [held, setHeld] = useState(false);

	useEffect(() => {
		if (reduceMotion || held || commits.length <= VISIBLE) return undefined;
		const timer = setInterval(() => setStart((value) => (value + 1) % commits.length), ROTATE_MS);
		return () => clearInterval(timer);
	}, [reduceMotion, held, commits.length]);

	const visible = Array.from({ length: Math.min(VISIBLE, commits.length) }, (_, offset) => commits[(start + offset) % commits.length]);

	return (
		<ul
			className="relative divide-y divide-border-subtle overflow-hidden border-y border-border-subtle"
			onMouseEnter={() => setHeld(true)}
			onMouseLeave={() => setHeld(false)}
			onFocus={() => setHeld(true)}
			onBlur={() => setHeld(false)}
		>
			<AnimatePresence initial={false} mode="popLayout">
				{visible.map((commit) => (
					<m.li
						key={commit.sha}
						layout
						initial={{ opacity: 0, y: 24 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -24 }}
						transition={
							reduceMotion
								? { duration: 0 }
								: {
										default: M3_SPRING.expressive.defaultSpatial,
										opacity: M3_SPRING.expressive.defaultEffects,
									}
						}
					>
						<a
							href={commit.url}
							target="_blank"
							rel="noopener noreferrer"
							className="flex min-h-14 items-center gap-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
						>
							<span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{commit.message}</span>
							<time dateTime={commit.date} className="shrink-0 text-xs tabular-nums text-muted-foreground">
								{commit.date.slice(5, 10).replace("-", ".")}
							</time>
						</a>
					</m.li>
				))}
			</AnimatePresence>
		</ul>
	);
}
