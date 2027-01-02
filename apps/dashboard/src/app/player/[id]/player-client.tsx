"use client";

import { type ReactNode, useState } from "react";
import Image from "next/image";
import { History, Music2, Play, Trophy } from "lucide-react";

import { EmptyState } from "@/components/primitives/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonLine } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatRelativeTimeFromISO as formatRelativeTime } from "@/lib/format";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { cn } from "@/lib/utils";

export interface PlayerTrack {
	id: string;
	title: string;
	artist: string;
	duration: number;
	thumbnail: string | null;
	url: string;
	source: string;
	totalPlays: number;
}

interface RecentEntry extends PlayerTrack {
	playedAt: string;
	requestedById: string | null;
}

interface TopEntry extends PlayerTrack {
	playCount: number;
}

interface PlayerStats {
	recent: RecentEntry[];
	top: TopEntry[];
	totalPlays: number;
}

const PAGE_SIZE = 10;

const playerStatsFetcher = createApiFetcher<PlayerStats>("재생 기록을 불러오지 못했어요.");

function TrackRow({
	index,
	track,
	meta,
	onPlay,
	playingUrl = null,
	disabled = false,
}: {
	index: number;
	track: PlayerTrack;
	meta: string;
	onPlay?: (track: PlayerTrack) => void;
	playingUrl?: string | null;
	disabled?: boolean;
}) {
	const safeUrl = /^https?:\/\//i.test(track.url) ? track.url : null;
	return (
		<div className="group/row flex min-w-0 items-center gap-3 rounded-row px-2 py-2 transition-colors duration-fast hover:bg-surface-2 pointer-coarse:active:bg-surface-2">
			<span className="w-4 shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{index + 1}</span>
			{track.thumbnail ? (
				<div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-control">
					<Image src={track.thumbnail} alt="" fill className="object-cover" sizes="40px" unoptimized />
				</div>
			) : (
				<div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-1 text-muted-foreground">
					<Music2 size={14} aria-hidden />
				</div>
			)}
			<div className="min-w-0 flex-1">
				{safeUrl ? (
					<a
						href={safeUrl}
						target="_blank"
						rel="noopener noreferrer"
						className="line-clamp-1 rounded-sm py-0.5 text-sm font-semibold text-foreground hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast"
					>
						{track.title}
					</a>
				) : (
					<p className="line-clamp-1 text-sm font-semibold text-foreground">{track.title}</p>
				)}
				<p className="truncate text-xs tabular-nums text-muted-foreground">{`${track.artist}, ${meta}`}</p>
			</div>
			{onPlay && (
				<Button
					variant="ghost"
					size="icon-sm"
					className={cn(
						"text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11 transition-opacity duration-fast pointer-fine:opacity-60 pointer-fine:group-hover/row:opacity-100 focus-visible:opacity-100",
						playingUrl === track.url && "pointer-fine:opacity-100",
					)}
					icon={<Play size={13} aria-hidden />}
					onClick={() => onPlay(track)}
					loading={playingUrl === track.url}
					disabled={disabled || playingUrl !== null}
					aria-label={`${track.title} 다시 재생`}
				/>
			)}
		</div>
	);
}

// The four share one row on a phone, so the labels stay about the same length.
const LIBRARY_TABS = [
	{ value: "top", label: "서버 인기" },
	{ value: "recent", label: "최근 재생" },
	{ value: "playlists", label: "내 목록" },
	{ value: "chart", label: "음악 차트" },
] as const;

export type LibraryTab = (typeof LIBRARY_TABS)[number]["value"];

export function LibraryTabs({ value, onChange }: { value: LibraryTab; onChange: (tab: LibraryTab) => void }) {
	return (
		<Tabs value={value} onValueChange={(key) => onChange(key as LibraryTab)} aria-label="곡 목록 보기" className="border-b border-border-subtle pb-1">
			<TabsList className="grid w-full grid-cols-4">
				{LIBRARY_TABS.map(({ value: tab, label }) => (
					<TabsTrigger key={tab} value={tab} className="min-w-0 px-1 pointer-coarse:min-h-11">
						{label}
					</TabsTrigger>
				))}
			</TabsList>
		</Tabs>
	);
}

export function TrackHistoryList({
	guildId,
	kind,
	onPlay,
	playingUrl = null,
	disabled = false,
}: {
	guildId: string;
	kind: "top" | "recent";
	onPlay?: (track: PlayerTrack) => void;
	playingUrl?: string | null;
	disabled?: boolean;
}) {
	const [visible, setVisible] = useState(PAGE_SIZE);
	const { data, error, isLoading, mutate } = useGuildResource<PlayerStats>(guildId, "/player", { fetcher: playerStatsFetcher });

	if (error) {
		return (
			<EmptyState
				icon={History}
				size="sm"
				title="재생 기록을 불러오지 못했어요."
				action={
					<Button variant="secondary" onClick={() => void mutate()}>
						다시 시도
					</Button>
				}
			/>
		);
	}

	if (isLoading) {
		return (
			<div className="space-y-2" aria-busy="true">
				{[0, 1, 2, 3, 4].map((row) => (
					<SkeletonLine key={row} height="h-14" />
				))}
			</div>
		);
	}

	const rows =
		kind === "top"
			? (data?.top ?? []).map((track) => ({ key: track.id, track, meta: `${track.playCount.toLocaleString()}회` }))
			: (data?.recent ?? []).map((track) => ({ key: `${track.id}-${track.playedAt}`, track, meta: formatRelativeTime(track.playedAt) }));

	if (rows.length === 0) {
		return kind === "top" ? (
			<EmptyState icon={Trophy} title="아직 인기 트랙이 없어요." size="sm" />
		) : (
			<EmptyState icon={History} title="최근 재생 기록이 없어요." size="sm" />
		);
	}

	return (
		<div className="space-y-2">
			<div className="-mx-2 space-y-0.5">
				{rows.slice(0, visible).map(({ key, track, meta }, index) => (
					<TrackRow key={key} index={index} track={track} meta={meta} onPlay={onPlay} playingUrl={playingUrl} disabled={disabled} />
				))}
			</div>
			{rows.length > visible && (
				<Button variant="ghost" className="w-full" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
					더 보기
				</Button>
			)}
		</div>
	);
}

export function PlayerClient({
	tab,
	onTabChange,
	children,
}: {
	tab: LibraryTab;
	onTabChange: (tab: LibraryTab) => void;
	children: ReactNode;
}) {
	return (
		<Card padding="lg">
			<LibraryTabs value={tab} onChange={onTabChange} />
			{children}
		</Card>
	);
}
