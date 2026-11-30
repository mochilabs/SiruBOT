"use client";

import React, { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import type { Track as TrackType } from "@sirubot/prisma";
import { formatTimeToKorean } from "@sirubot/utils/time";
import { Crown } from "lucide-react";
import useSWR from "swr";

import { FavoriteHeart } from "@/components/player/favorite-heart";
import { MockThumbnail } from "@/components/primitives/mock-thumbnail";
import { TrackListenLink } from "@/components/track-listen-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonLine } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import type { ChartEntry } from "@/lib/track-chart";
import { withPending } from "@/lib/with-pending";

interface TrackListProps {
	entries: ChartEntry[];
	playsLabel: string;
}

const BATCH_SIZE = 10;

export const TrackList = memo(function TrackList({ entries, playsLabel }: TrackListProps) {
	const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
	const { favoriteIds, toggle } = useFavoriteIds(
		entries.slice(0, visibleCount).flatMap((e) => (e.trackId ? [e.trackId] : [])),
	);

	const { ref: sentinelRef } = useInView({
		onChange: (inView) => {
			if (inView && visibleCount < entries.length) {
				setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, entries.length));
			}
		},
		rootMargin: "300px",
	});

	const visibleEntries = entries.slice(0, visibleCount);

	return (
		<div className="w-full space-y-2">
			{visibleEntries.map((entry, index) => (
				<AnimatedTrackItem
					key={entry.id}
					entry={entry}
					playsLabel={playsLabel}
					staggerIndex={index % BATCH_SIZE}
					favorite={entry.trackId ? favoriteIds.has(entry.trackId) : false}
					onToggleFavorite={toggle}
				/>
			))}
			{visibleCount < entries.length && (
				<div ref={sentinelRef} className="h-px" />
			)}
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
		<div role="status" aria-label="차트를 불러오는 중" className="w-full space-y-2">
			{Array.from({ length: rows }, (_, i) => (
				<div key={i} className="bg-surface-2 rounded-card flex items-center gap-2.5 sm:gap-4 p-3 sm:p-4">
					<div className="hidden sm:flex w-10 justify-center shrink-0">
						<SkeletonLine width="1.25rem" height="h-5" className="bg-border" />
					</div>
					<Skeleton className="h-12 w-12 sm:h-16 sm:w-16 shrink-0 rounded-card bg-border" />
					<div className="min-w-0 flex-1 space-y-2">
						<SkeletonLine width="45%" height="h-4 sm:h-5" className="bg-border" />
						<SkeletonLine width="30%" height="h-3 sm:h-4" className="bg-border" />
						<SkeletonLine width="25%" height="h-3" className="bg-border sm:hidden" />
					</div>
					<div className="flex items-center gap-1.5 sm:gap-4 pr-0.5 sm:pr-2 shrink-0">
						<SkeletonLine width="4rem" height="h-4" className="hidden bg-border sm:block" />
						<SkeletonLine width="2.5rem" height="h-6" className="hidden bg-border sm:block" />
						<Skeleton className="h-8 w-8 sm:h-10 sm:w-10 rounded-control bg-border" />
						<Skeleton className="h-8 w-8 sm:w-14 rounded-control bg-border" />
					</div>
				</div>
			))}
			<span className="sr-only">차트를 불러오는 중이에요.</span>
		</div>
	);
}

const AnimatedTrackItem = memo(function AnimatedTrackItem({
	entry,
	playsLabel,
	staggerIndex,
	favorite,
	onToggleFavorite,
}: {
	entry: ChartEntry;
	playsLabel: string;
	staggerIndex: number;
	favorite: boolean;
	onToggleFavorite: (trackId: string) => Promise<void>;
}) {
	const { ref, inView } = useInView({
		triggerOnce: true,
		threshold: 0.05,
	});

	const delay = staggerIndex * 50;

	return (
		<div
			ref={ref}
			className="motion-reduce:!transition-none motion-reduce:!transform-none"
			style={{
				opacity: inView ? 1 : 0,
				transform: inView ? "none" : "translateY(16px)",
				transition: `opacity var(--motion-base) var(--ease-out-expo) ${delay}ms, transform var(--motion-base) var(--ease-out-expo) ${delay}ms`,
			}}
		>
			<TrackItem entry={entry} playsLabel={playsLabel} favorite={favorite} onToggleFavorite={onToggleFavorite} />
		</div>
	);
});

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
			variant="state-toggle"
			size="icon-sm"
			active={favorite}
			aria-pressed={favorite}
			onClick={handleClick}
			disabled={pending}
			title={favorite ? "즐겨찾기 제거" : "즐겨찾기에 추가"}
			className="sm:h-10 sm:w-10"
		>
			<FavoriteHeart filled={favorite} burstKey={heartBurst} className="size-4 sm:size-5" />
			<span className="sr-only">{favorite ? "즐겨찾기 제거" : "즐겨찾기에 추가"}</span>
		</Button>
	);
}

function RankChange({ change }: { change: ChartEntry["rankChange"] }) {
	if (change === null) return null;
	if (change === "new") {
		return (
			<Badge variant="primary" size="sm" title="이번 기간에 새로 들어온 곡">
				NEW
			</Badge>
		);
	}
	if (change === 0) {
		return (
			<span className="text-2xs font-bold text-muted-foreground" title="순위 변동 없음">
				–
			</span>
		);
	}
	const up = change > 0;
	return (
		<span
			className={`text-2xs font-extrabold tabular-nums ${up ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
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
	const { rank } = entry;
	const isTopThree = rank <= 3;

	return (
		<div className="bg-surface-2 rounded-card group relative flex items-center gap-2.5 sm:gap-4 p-3 sm:p-4 transition-colors duration-fast">
			<div className="hidden sm:flex w-10 flex-col items-center justify-center gap-0.5 shrink-0">
				{isTopThree ? (
					<Crown className={`h-6 w-6 ${rank === 1 ? "text-rank-1" : rank === 2 ? "text-rank-2" : "text-rank-3"}`} />
				) : (
					<span className="text-base font-bold text-muted-foreground">{rank}</span>
				)}
				<RankChange change={entry.rankChange} />
			</div>

			<div className="relative h-12 w-12 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-card bg-muted/20">
				<div className="absolute top-0 left-0 z-10 sm:hidden flex items-center justify-center min-w-5 h-5 bg-surface-3 rounded-br-control px-1.5 shadow-sm">
					{isTopThree ? (
						<Crown className={`h-3 w-3 ${rank === 1 ? "text-rank-1" : rank === 2 ? "text-rank-2" : "text-rank-3"}`} />
					) : (
						<span className="text-xs font-extrabold tracking-tighter text-foreground">{rank}</span>
					)}
				</div>

				{entry.thumbnail && !imgError ? (
					<Image
						src={entry.thumbnail}
						alt=""
						aria-hidden
						fill
						sizes="64px"
						unoptimized
						className="object-cover"
						onError={() => setImgError(true)}
					/>
				) : (
					<MockThumbnail className="h-full w-full" />
				)}
			</div>

			<div className="min-w-0 flex-1">
				<h2 className="truncate text-base sm:text-lg font-extrabold text-foreground leading-tight" title={entry.title}>
					{/^https?:\/\//i.test(entry.url ?? "") ? (
						<a
							href={entry.url!}
							target="_blank"
							rel="noopener noreferrer"
							className="hover:text-primary-text hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors duration-fast"
						>
							{entry.title}
						</a>
					) : (
						entry.title
					)}
				</h2>
				<p className="mt-0.5 truncate text-sm sm:text-base font-bold text-muted-foreground" title={entry.artist}>
					{entry.artist}
				</p>
				<p className="mt-1 truncate text-xs font-medium text-muted-foreground sm:hidden">
					<RankChange change={entry.rankChange} /> {entry.duration > 0 ? `${formatTimeToKorean(entry.duration / 1000)} · ` : ""}
					<span className="font-bold text-primary-text tabular-nums">{entry.plays.toLocaleString()}</span>회
				</p>
			</div>

			<div className="flex items-center gap-1.5 sm:gap-4 pr-0.5 sm:pr-2 shrink-0">
				<p className="hidden sm:block w-20 text-right text-sm font-medium text-muted-foreground tabular-nums">
					{entry.duration > 0 ? formatTimeToKorean(entry.duration / 1000) : ""}
				</p>
				<div className="hidden sm:block text-right">
					<p className="text-base sm:text-lg font-extrabold text-primary-text leading-none tabular-nums">{entry.plays.toLocaleString()}</p>
					<p className="hidden sm:block mt-1 text-xs text-muted-foreground font-bold">{playsLabel}</p>
				</div>

				{entry.trackId && (
					<FavoriteButton trackId={entry.trackId} favorite={favorite} onToggle={onToggleFavorite} />
				)}

				<TrackListenLink url={entry.url} title={entry.title} compact />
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
