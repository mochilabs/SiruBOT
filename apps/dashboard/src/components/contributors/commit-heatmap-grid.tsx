"use client";

import { type CSSProperties, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";

import { cn } from "@/lib/utils";

export interface CommitWeek {
	week: number;
	days: number[];
}

function heatLevel(commits: number): 0 | 1 | 2 | 3 | 4 {
	if (commits <= 0) return 0;
	if (commits <= 2) return 1;
	if (commits <= 5) return 2;
	if (commits <= 10) return 3;
	return 4;
}

const HEAT_CLASSES = ["bg-surface-2", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary-control"] as const;

const formatDay = (seconds: number) =>
	new Date(seconds * 1000).toLocaleDateString("ko-KR", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

const FILL_SPREAD_MS = 1400;
const FILL_JITTER_MS = 90;

/** A stable 0..1 scatter per cell, so the jitter matches between server and client. */
function scatter(index: number): number {
	return (((index + 1) * 2654435761) >>> 0) / 4294967296;
}

/**
 * The fill ripples out from the middle of the grid. Distance runs through sin(d·π/2), so the wave leaves
 * the centre quickly and slows as it reaches the edges; a little jitter keeps the ring from looking drawn.
 */
function fillDelay(weekIndex: number, dayIndex: number, weekCount: number): number {
	const dx = weekIndex - (weekCount - 1) / 2;
	const dy = dayIndex - 3;
	const maxDistance = Math.hypot((weekCount - 1) / 2, 3) || 1;
	const distance = Math.hypot(dx, dy) / maxDistance;
	const jitter = (scatter(weekIndex * 7 + dayIndex) - 0.5) * FILL_JITTER_MS;
	return Math.max(0, Math.round(Math.sin((distance * Math.PI) / 2) * FILL_SPREAD_MS + jitter));
}

interface Tip {
	text: string;
	x: number;
	y: number;
}

// compact는 좁은 카드용이라 가로 스크롤 없이 칸이 폭에 맞춰 줄어요.
// reveal은 화면에 들어올 때 가운데부터 바깥으로 퍼지며 커밋한 날 칸이 채워져요.
export function CommitHeatmapGrid({ weeks, compact = false, reveal = false }: { weeks: CommitWeek[]; compact?: boolean; reveal?: boolean }) {
	const [tip, setTip] = useState<Tip | null>(null);
	const { ref: viewRef, inView } = useInView({ threshold: 0.3, triggerOnce: true, skip: !reveal });
	const rootRef = useRef<HTMLDivElement>(null);

	const show = (cell: HTMLElement, text: string) => {
		const root = rootRef.current?.getBoundingClientRect();
		if (!root) return;
		const rect = cell.getBoundingClientRect();
		const half = 88;
		const x = Math.min(Math.max(rect.left + rect.width / 2 - root.left, half), root.width - half);
		setTip({ text, x, y: rect.top - root.top });
	};

	return (
		<div ref={rootRef} className="relative mt-4" onPointerLeave={() => setTip(null)}>
			<div
				role="img"
				aria-label="주간 커밋 히트맵"
				className="overflow-x-auto scrollbar-none"
				onScroll={() => setTip(null)}
				ref={(el) => {
					if (el) el.scrollLeft = el.scrollWidth;
				}}
			>
				<div ref={viewRef} className={`flex gap-[3px] ${compact ? "" : "min-w-[690px]"}`}>
					{weeks.map((week, weekIndex) => (
						<div key={week.week} className="flex min-w-0 flex-1 flex-col gap-[3px]">
							{week.days.map((commits, dayIndex) => {
								const text = `${formatDay(week.week + dayIndex * 86400)}, ${commits}커밋`;
								const level = heatLevel(commits);
								const handlers = {
									onPointerEnter: (event: React.PointerEvent<HTMLElement>) => show(event.currentTarget, text),
									onClick: (event: React.MouseEvent<HTMLElement>) => show(event.currentTarget, text),
								};
								if (!reveal || level === 0) {
									return <span key={dayIndex} {...handlers} className={`aspect-square w-full rounded-[2px] hover:ring-1 hover:ring-foreground/60 ${HEAT_CLASSES[level]}`} />;
								}
								const delay = fillDelay(weekIndex, dayIndex, weeks.length);
								return (
									<span key={dayIndex} {...handlers} className="relative aspect-square w-full rounded-[2px] bg-surface-2 hover:ring-1 hover:ring-foreground/60">
										<span
											aria-hidden
											className={cn(
												"absolute inset-0 rounded-[2px] opacity-0 motion-reduce:opacity-100",
												HEAT_CLASSES[level],
												inView && "animate-cell-fill motion-reduce:animate-none",
											)}
											style={{ animationDelay: `${delay}ms` } as CSSProperties}
										/>
									</span>
								);
							})}
						</div>
					))}
				</div>
			</div>
			{tip && (
				<div
					role="tooltip"
					className="pointer-events-none absolute z-10 w-max -translate-x-1/2 -translate-y-full rounded-control bg-foreground px-2.5 py-1.5 text-xs font-semibold tabular-nums text-background shadow-lg"
					style={{ left: tip.x, top: tip.y - 6 }}
				>
					{tip.text}
				</div>
			)}
		</div>
	);
}

export function CommitHeatmapLegend() {
	return (
		<>
			{HEAT_CLASSES.map((cls) => (
				<span key={cls} className={`size-[10px] rounded-[2px] ${cls}`} aria-hidden />
			))}
		</>
	);
}