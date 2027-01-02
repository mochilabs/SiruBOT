"use client";

import { ArrowDown, ArrowUp, Minus } from "lucide-react";

import { Card } from "@/components/ui/card";
import { useCountUp } from "@/hooks/use-count-up";
import { cn } from "@/lib/utils";

type Trend = "up" | "down" | "neutral";

export interface StatCardProps {
	icon?: React.ComponentType<{ className?: string }>;
	label: string;
	value: string | number;
	sub?: string;
	trend?: Trend;
	trendValue?: string;
	countUp?: boolean;
	className?: string;
}

const trendConfig: Record<Trend, { color: string; Icon: React.ComponentType<{ className?: string }> }> = {
	up: { color: "text-success", Icon: ArrowUp },
	down: { color: "text-destructive", Icon: ArrowDown },
	neutral: { color: "text-muted-foreground", Icon: Minus },
};

function CountUpStatValue({ value }: { value: number }) {
	const { ref, value: display } = useCountUp({ end: value });
	return (
		<span ref={ref} className="tabular-nums">
			{Math.round(display).toLocaleString("ko-KR")}
		</span>
	);
}

function StatValue({ value, countUp }: { value: string | number; countUp: boolean }) {
	if (typeof value !== "number" || !Number.isFinite(value)) return <>{value}</>;
	if (countUp) return <CountUpStatValue value={value} />;
	return <span className="tabular-nums">{Math.round(value).toLocaleString("ko-KR")}</span>;
}

export function StatCard({ icon: Icon, label, value, sub, trend, trendValue, countUp = false, className }: StatCardProps) {
	const t = trend ? trendConfig[trend] : null;

	return (
		<Card className={cn("gap-3 rounded-card border-0 p-4 shadow-none sm:p-6 text-foreground ring-0", className)}>
			<div className="flex items-start justify-between gap-3">
				<p className="text-xs font-medium text-muted-foreground">{label}</p>
				{Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
			</div>
			<div className="space-y-1">
				<div className="flex items-baseline gap-2">
					<p className="text-2xl font-bold tabular-nums text-foreground">
						<StatValue value={value} countUp={countUp} />
					</p>
					{t && trendValue && (
						<span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", t.color)}>
							<t.Icon className="h-3 w-3" aria-hidden />
							{trendValue}
						</span>
					)}
				</div>
				{sub && <p className="text-xs sm:text-sm text-muted-foreground break-keep leading-snug">{sub}</p>}
			</div>
		</Card>
	);
}
