"use client";

import { useRef, useState } from "react";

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

interface Tip {
	text: string;
	x: number;
	y: number;
}

// compact는 좁은 카드용이라 가로 스크롤 없이 칸이 폭에 맞춰 줄어요.
export function CommitHeatmapGrid({ weeks, compact = false }: { weeks: CommitWeek[]; compact?: boolean }) {
	const [tip, setTip] = useState<Tip | null>(null);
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
				<div className={`flex gap-[3px] ${compact ? "" : "min-w-[690px]"}`}>
					{weeks.map((week) => (
						<div key={week.week} className="flex min-w-0 flex-1 flex-col gap-[3px]">
							{week.days.map((commits, dayIndex) => {
								const text = `${formatDay(week.week + dayIndex * 86400)}, ${commits}커밋`;
								return (
									<span
										key={dayIndex}
										onPointerEnter={(event) => show(event.currentTarget, text)}
										onClick={(event) => show(event.currentTarget, text)}
										className={`aspect-square w-full rounded-[2px] hover:ring-1 hover:ring-foreground/60 ${HEAT_CLASSES[heatLevel(commits)]}`}
									/>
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