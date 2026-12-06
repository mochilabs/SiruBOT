"use client";

import React, { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import type { Track as TrackType } from "@sirubot/prisma";
import { formatTimeToKorean } from "@sirubot/utils/time";
import useSWR from "swr";

import { FavoriteHeart } from "@/components/player/favorite-heart";
import { MockThumbnail } from "@/components/primitives/mock-thumbnail";
import { TrackTitleLink } from "@/components/track-title-link";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonLine } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import type { ChartEntry } from "@/lib/track-chart";
import { withPending } from "@/lib/with-pending";

interface TrackListProps {
	entries: ChartEntry[];
	playsLabel: string;
}

export const TrackList = memo(function TrackList({ entries, playsLabel }: TrackListProps) {
	const { favoriteIds, toggle } = useFavoriteIds(entries.flatMap((e) => (e.trackId ? [e.trackId] : [])));

	return (
		<div className="w-full">
			<div className="hidden items-center gap-4 border-b border-border-subtle px-3 pb-3 text-xs font-medium text-muted-foreground sm:flex" aria-hidden>
				<span className="w-10 text-center">순위</span>
				<span className="flex-1">곡 정보</span>
				<span className="w-20 text-right">재생 시간</span>
				<span className="w-20 text-right">{playsLabel}</span>
				<span className="w-10" />
			</div>
			{entries.map((entry) => (
				<TrackItem
					key={entry.id}
					entry={entry}
					playsLabel={playsLabel}
					favorite={entry.trackId ? favoriteIds.has(entry.trackId) : false}
					onToggleFavorite={toggle}
				/>
			))}
		</div>
	);
});

async function sendFavoriteToggle(trackId: string, wasFavorite: boolean): Promise<void> {
	const res = await fetch(
		wasFavorite ? `/api/favorites?trackId=${encodeURIComponent(trackId)}` : "/api/favorites",
		wasFavorite
			? { method: "DELETE" }
			: { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trackId }) },
	);
	const json = (await res.json().catch(() => ({}))) as { error?: string; alreadyRemoved?: boolean };
	if (res.status === 401) throw new Error("로그인하면 즐겨찾기를 쓸 수 있어요.");
	if (!res.ok && res.status !== 409 && !(res.status === 404 && json.alreadyRemoved)) {
		throw new Error(json.error || "요청을 처리하지 못했어요.");
	}
}

export function TrackListSkeleton({ rows = 8 }: { rows?: number }) {
	return (
		<div role="status" aria-label="차트를 불러오는 중" className="w-full">
			<div className="hidden h-7 border-b border-border-subtle sm:block" />
			{Array.from({ length: rows }, (_, i) => (
				<div key={i} className="flex items-center gap-3 border-b border-border-subtle px-2 py-3 sm:gap-4 sm:px-3">
					<div className="flex w-8 shrink-0 justify-center sm:w-10">
						<SkeletonLine width="1.25rem" height="h-5" />
					</div>
					<Skeleton className="h-12 w-12 shrink-0 rounded-control sm:h-14 sm:w-14" />
					<div className="min-w-0 flex-1 space-y-2">
						<SkeletonLine width="45%" height="h-4" />
						<SkeletonLine width="30%" height="h-3" />
					</div>
					<SkeletonLine width="3.5rem" height="h-4" className="hidden sm:block" />
					<SkeletonLine width="2.5rem" height="h-4" className="hidden sm:block" />
					<Skeleton className="h-10 w-10 shrink-0 rounded-control" />
				</div>
			))}
			<span className="sr-only">차트를 불러오는 중이에요.</span>
		</div>
	);
}

function useFavoriteIds(trackIds: string[]) {
	const key = trackIds.length > 0 ? `/api/favorites?trackIds=${encodeURIComponent(trackIds.join(","))}` : null;
	const { data, mutate } = useSWR<{ trackIds: string[] }>(key, { keepPreviousData: true });

	const favoriteIds = useMemo(() => new Set(data?.trackIds ?? []), [data]);
	const favoriteRef = useRef(favoriteIds);
	useLayoutEffect(() => {
		favoriteRef.current = favoriteIds;
	});

	const toggle = async (trackId: string) => {
		const wasFavorite = favoriteRef.current.has(trackId);
		const next = new Set(favoriteRef.current);
		next[wasFavorite ? "delete" : "add"](trackId);
		favoriteRef.current = next;
		await mutate(
			(cur) => {
				const set = new Set(cur?.trackIds ?? []);
				set[wasFavorite ? "delete" : "add"](trackId);
				return { trackIds: [...set] };
			},
			{ revalidate: false },
		);
		await sendFavoriteToggle(trackId, wasFavorite).finally(() => mutate());
	};

	return { favoriteIds, toggle };
}

function FavoriteButton({
	trackId,
	favorite,
	onToggle,
}: {
	trackId: string;
	favorite: boolean;
	onToggle: (trackId: string) => Promise<void>;
}) {
	const [pending, setPending] = useState(false);
	const [heartBurst, setHeartBurst] = useState(0);
	const toast = useToast();

	const handleClick = async (e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		if (pending) return;
		if (!favorite) setHeartBurst((n) => n + 1);
		await withPending(setPending, async () => {
			try {
				await onToggle(trackId);
			} catch (err) {
				toast.error(err instanceof Error ? err.message : "즐겨찾기 처리에 실패했어요.");
			}
		});
	};

	return (
		<Button
			variant="ghost"
			size="icon"
			aria-pressed={favorite}
			onClick={handleClick}
			disabled={pending}
			title={favorite ? "즐겨찾기 제거" : "즐겨찾기에 추가"}
			className={favorite ? "text-primary-text" : "text-muted-foreground hover:text-foreground"}
		>
			<FavoriteHeart filled={favorite} burstKey={heartBurst} className="size-5" />
			<span className="sr-only">{favorite ? "즐겨찾기 제거" : "즐겨찾기에 추가"}</span>
		</Button>
	);
}

function RankChange({ change }: { change: ChartEntry["rankChange"] }) {
	if (change === null) return null;
	if (change === "new") {
		return (
			<span className="text-2xs font-medium text-muted-foreground" title="이번 기간에 새로 들어온 곡">
				신규
			</span>
		);
	}
	if (change === 0) {
		return (
			<span className="text-2xs font-medium text-muted-foreground" title="순위 변동 없음">
				–
			</span>
		);
	}
	const up = change > 0;
	return (
		<span
			className={`text-2xs font-medium tabular-nums ${up ? "text-success" : "text-destructive"}`}
			title={`직전 기간보다 ${Math.abs(change)}계단 ${up ? "상승" : "하락"}`}
		>
			{up ? "▲" : "▼"}
			{Math.abs(change)}
		</span>
	);
}

export const TrackItem = memo(function TrackItem({
	entry,
	playsLabel,
	favorite,
	onToggleFavorite,
}: {
	entry: ChartEntry;
	playsLabel: string;
	favorite: boolean;
	onToggleFavorite: (trackId: string) => Promise<void>;
}) {
	const [imgError, setImgError] = useState(false);
	const duration = entry.duration > 0 ? formatTimeToKorean(entry.duration / 1000) : "";

	return (
		<div className="group/track relative flex items-center gap-3 border-b border-border-subtle px-2 py-3 transition-colors duration-fast hover:bg-surface-2 sm:gap-4 sm:px-3">
			<div className="flex w-8 shrink-0 flex-col items-center gap-0.5 sm:w-10">
				<span className={`text-base tabular-nums sm:text-lg ${entry.rank <= 3 ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}>
					{entry.rank}
				</span>
				<RankChange change={entry.rankChange} />
			</div>

			<div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-control bg-muted/20 sm:h-14 sm:w-14">
				{entry.thumbnail && !imgError ? (
					<Image
						src={entry.thumbnail}
						alt=""
						aria-hidden
						fill
						sizes="56px"
						unoptimized
						className="object-cover"
						onError={() => setImgError(true)}
					/>
				) : (
					<MockThumbnail className="h-full w-full" />
				)}
			</div>

			<div className="min-w-0 flex-1">
				<h2 className="truncate text-base font-medium text-foreground" title={entry.title}>
					<TrackTitleLink url={entry.url} title={entry.title} />
				</h2>
				<p className="truncate text-sm text-muted-foreground" title={entry.artist}>
					{entry.artist}
				</p>
				<p className="truncate text-xs text-muted-foreground/70 tabular-nums sm:hidden">
					{duration && `${duration} · `}
					{entry.plays.toLocaleString()}회
				</p>
			</div>

			<p className="hidden w-20 shrink-0 text-right text-sm text-muted-foreground tabular-nums sm:block">{duration}</p>
			<p className="hidden w-20 shrink-0 text-right text-sm font-medium text-foreground tabular-nums sm:block" title={playsLabel}>
				{entry.plays.toLocaleString()}
			</p>

			<div className="relative z-10 flex w-10 shrink-0 justify-center">
				{entry.trackId && <FavoriteButton trackId={entry.trackId} favorite={favorite} onToggle={onToggleFavorite} />}
			</div>
		</div>
	);
});

export function Track({ track }: { track: TrackType }) {
	const [imgError, setImgError] = useState(false);

	return (
		<div className="bg-surface-1 rounded-card flex items-center gap-3 p-3 transition-colors duration-fast">
			<div className="relative h-14 w-14 overflow-hidden rounded-card">
				{track.thumbnail && !imgError ? (
					<Image
						src={track.thumbnail}
						alt=""
						aria-hidden
						fill
						sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
						unoptimized
						className="object-cover"
						onError={() => setImgError(true)}
					/>
				) : (
					<MockThumbnail className="h-full w-full" />
				)}
			</div>
			<div className="min-w-0 flex-1">
				<h3 className="truncate text-base font-semibold text-foreground" title={track.title}>
					{/^https?:\/\//i.test(track.url ?? "") ? (
						<a
							href={track.url!}
							target="_blank"
							rel="noopener noreferrer"
							className="hover:text-primary-text hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors duration-fast"
						>
							{track.title}
						</a>
					) : (
						track.title
					)}
				</h3>
				<p className="truncate text-sm font-normal text-muted-foreground" title={track.artist}>
					{track.artist}
				</p>
				<p className="text-sm font-medium text-primary-text">{track.totalPlays.toLocaleString()}회 재생</p>
			</div>
		</div>
	);
}
