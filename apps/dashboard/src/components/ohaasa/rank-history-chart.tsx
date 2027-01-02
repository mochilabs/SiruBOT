"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, type TooltipContentProps, XAxis, YAxis } from "recharts";

import type { RankPoint } from "@/lib/ohaasa-history";

const RANK_TICKS = [1, 3, 6, 9, 12];

function dayLabel(date: string): string {
  const [, month, day] = date.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function RankTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload as RankPoint | undefined;
  return (
    <div className="rounded-menu border border-border-subtle bg-popover px-2.5 py-2 shadow-2xl">
      <p className="text-2xs font-medium text-muted-foreground">{dayLabel(String(label ?? ""))}</p>
      <p className="text-sm font-semibold tabular-nums text-foreground">{point?.rank != null ? `${point.rank}위` : "아직 쌓인 기록이 없어요"}</p>
      {point?.average != null && <p className="text-2xs tabular-nums text-muted-foreground">7일 평균 {point.average.toFixed(1)}위</p>}
    </div>
  );
}

export function RankHistoryChart({ points, label }: { points: RankPoint[]; label: string }) {
  const latest = [...points].reverse().find((point) => point.rank !== null);
  return (
    <div className="space-y-2">
      <div className="flex gap-4 text-xs text-muted-foreground" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-primary-control" />
          7일 평균
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-muted-foreground/50" />
          날마다
        </span>
      </div>
      <div role="img" aria-label={`${label} 순위 추이${latest ? `, 최근 ${latest.rank}위` : ""}`}>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={points} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={dayLabel}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={{ stroke: "var(--border-subtle)" }}
              minTickGap={24}
            />
            <YAxis
              reversed
              domain={[1, 12]}
              ticks={RANK_TICKS}
            interval={0}
              allowDecimals={false}
              tickFormatter={(value: number) => `${value}위`}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              width={36}
            />
            <Tooltip content={(props) => <RankTooltip {...props} />} cursor={{ stroke: "var(--border-strong)" }} />
            <Line
              type="linear"
              dataKey="rank"
              name={label}
              stroke="var(--muted-foreground)"
              strokeOpacity={0.45}
              strokeWidth={1}
              dot={points.length <= 31 ? { r: 2, fill: "var(--muted-foreground)", fillOpacity: 0.6, strokeWidth: 0 } : false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: "var(--foreground)" }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="average"
              name="7일 평균"
              stroke="var(--primary-control)"
              strokeWidth={2.5}
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
