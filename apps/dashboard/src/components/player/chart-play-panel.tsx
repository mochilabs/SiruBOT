"use client";

import { useState } from "react";
import { MUSIC_CHART_IDS, MUSIC_CHARTS, type MusicChart, type MusicChartId } from "@sirubot/utils/charts";
import type { PlayerWebPlayOutcome } from "@sirubot/utils/playerWeb";
import { Play, Trophy } from "lucide-react";

import { EmptyState } from "@/components/primitives/empty-state";
import { Button } from "@/components/ui/button";
import { SafeArtwork } from "@/components/ui/safe-artwork";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SkeletonLine } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { playerErrorMessage } from "@/lib/player-error";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { cn } from "@/lib/utils";

const COUNTS = [10, 30, 50, 100] as const;

const chartFetcher = createApiFetcher<MusicChart>("차트를 불러오지 못했어요.");
const updatedAt = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" });

async function requestPlayChart(guildId: string, chartId: MusicChartId, count: number): Promise<{ ok: true; play: PlayerWebPlayOutcome | null } | { ok: false; error: string | null }> {
	try {
		const res = await fetch(`/api/servers/${guildId}/player/play-chart`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ chartId, count }),
		});
		const body = (await res.json().catch(() => null)) as { error?: string; play?: PlayerWebPlayOutcome | null } | null;
		return res.ok ? { ok: true, play: body?.play ?? null } : { ok: false, error: body?.error ?? null };
	} catch {
		return { ok: false, error: null };
	}
}

export function ChartPlayPanel({ guildId, canPlay }: { guildId: string; canPlay: boolean }) {
	const toast = useToast();
	const [chartId, setChartId] = useState<MusicChartId>("melon");
	const [count, setCount] = useState<(typeof COUNTS)[number]>(10);
	const [pending, setPending] = useState(false);
	const { data: chart, error, isLoading, mutate } = useGuildResource<MusicChart>(guildId, `/player/charts/${chartId}`, { fetcher: chartFetcher });
	const entries = chart?.entries.slice(0, count) ?? [];

	const play = async () => {
		if (pending) return;
		setPending(true);
		const result = await requestPlayChart(guildId, chartId, count);
		setPending(false);
		if (!result.ok) {
			toast.error(playerErrorMessage(result.error, "차트를 재생하지 못했어요."));
			return;
		}
		const added = result.play?.count;
		toast.success(result.play?.status === "queued" ? "대기열에 추가했어요." : "재생을 시작했어요.", `${MUSIC_CHARTS[chartId].label}${added ? `, ${added}곡` : ""}`);
	};

	return (
		<div className="flex flex-col gap-3">
			<Select value={chartId} onValueChange={(value) => value && setChartId(value as MusicChartId)}>
				<SelectTrigger className="w-full data-[size=default]:h-10 pointer-coarse:data-[size=default]:h-11" aria-label="차트">
					<SelectValue>{(value) => MUSIC_CHARTS[value as MusicChartId].label}</SelectValue>
				</SelectTrigger>
				<SelectContent>
					{MUSIC_CHART_IDS.map((id) => (
						<SelectItem key={id} value={id}>
							{MUSIC_CHARTS[id].label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<div className="flex items-center gap-3">
				<div role="group" aria-label="몇 위까지 재생할까요" className="grid min-w-0 flex-1 grid-cols-4 gap-1.5">
					{COUNTS.map((value) => (
						<button
							key={value}
							type="button"
							aria-pressed={value === count}
							onClick={() => setCount(value)}
							className={cn(
								"h-10 cursor-pointer rounded-control text-sm tabular-nums transition-control active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:h-11",
								value === count ? "bg-accent font-semibold text-accent-foreground" : "bg-surface-2 font-medium text-muted-foreground hover:bg-surface-3",
							)}
						>
							{value}위
						</button>
					))}
				</div>
				<Button
					variant="primary"
					className="h-10 shrink-0 px-4 pointer-coarse:h-11"
					icon={<Play size={14} aria-hidden />}
					loading={pending}
					disabled={!canPlay || pending || entries.length === 0}
					onClick={() => void play()}
					aria-label={`${count}위까지 재생`}
				>
					재생
				</Button>
			</div>

			{error ? (
				<EmptyState
					icon={Trophy}
					size="sm"
					title="차트를 불러오지 못했어요."
					action={
						<Button variant="secondary" onClick={() => void mutate()}>
							다시 시도
						</Button>
					}
				/>
			) : isLoading || !chart ? (
				<div className="space-y-2" role="status" aria-label="불러오는 중">
					{[0, 1, 2, 3, 4].map((row) => (
						<SkeletonLine key={row} height="h-11" />
					))}
				</div>
			) : (
				<>
					<ol className="-mx-2 space-y-0.5 sm:max-h-[28rem] sm:overflow-y-auto sm:scrollbar-none">
						{entries.map((entry) => (
							<li key={entry.rank} className="flex min-h-11 min-w-0 items-center gap-3 rounded-row px-2 py-1.5">
								<span className="w-7 shrink-0 text-center text-sm font-bold tabular-nums text-foreground">{entry.rank}</span>
								<SafeArtwork src={entry.artworkUrl} alt="" loading="lazy" className="size-10 shrink-0 rounded-control" />
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-semibold text-foreground">{entry.title}</span>
									<span className="block truncate text-xs text-muted-foreground">{entry.artist}</span>
								</span>
							</li>
						))}
					</ol>
					<p className="text-xs text-muted-foreground">{updatedAt.format(chart.fetchedAt)}에 가져온 순위예요.</p>
				</>
			)}
		</div>
	);
}
