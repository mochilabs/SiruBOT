"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { PLAYER_WEB_CODE_SEARCH_EMPTY, type PlayerWebPlayOutcome } from "@sirubot/utils/playerWeb";
import { formatDuration } from "@sirubot/utils/time";
import { ChevronRight, ListMusic, Loader2, Play, Search, X } from "lucide-react";

import { PlayerClient, type PlayerTrack } from "@/app/player/[id]/player-client";
import { SupportingPaneLayout } from "@/components/layout/supporting-pane-layout";
import PlayerLiveTab from "@/components/player/player-live-tab";
import { PlaylistPlayPicker } from "@/components/player/playlist-play-picker";
import { EmptyState } from "@/components/primitives/empty-state";
import { StatusDot } from "@/components/primitives/status-dot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SkeletonLine } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useDebounce } from "@/hooks/use-debounce";
import { useMinWidth } from "@/hooks/use-window-class";
import { playerErrorMessage } from "@/lib/player-error";
import { prettySourceName } from "@/utils";

import { CONTROL_BLOCKED_HINT } from "./player-command";
import { useVoiceContext } from "./voice-context";
interface TrackSummary {
	title: string;
	author: string;
	durationMs: number;
	artworkUrl: string | null;
	uri: string;
	sourceName: string | null;
	isStream: boolean;
}

const isSafeArtworkUrl = (value: string) => /^https:\/\//i.test(value.trim());
const isPlayableUrl = (value: string) => /^https?:\/\//i.test(value.trim());

function VoiceStatusBadge({ guildId, compact = false }: { guildId: string; compact?: boolean }) {
	const { data, error, isLoading } = useVoiceContext(guildId);

	if (isLoading) return <SkeletonLine width="72px" height="h-6" />;
	if (error || !data?.voice) {
		return (
			<Badge variant="warning" dot>
				음성 상태를 확인할 수 없어요</Badge>
		);
	}

	const { voice } = data;
	return (
		<span className="flex flex-wrap items-center gap-2">
			{voice.inVoice ? (
				compact ? (
					<span className="inline-flex items-center" title={`${voice.voiceChannelName ?? "음성 채널"} 접속 중`}>
						<StatusDot size="sm" status="ready" />
						<span className="sr-only">{voice.voiceChannelName ?? "음성 채널"} 접속 중</span>
					</span>
				) : (
					<StatusDot size="sm" status="ready" label={voice.voiceChannelName ?? "음성 채널"} />
				)
			) : (
				<Badge variant="warning" dot>
					음성 채널 미접속
				</Badge>
			)}
			{!voice.canControl && !compact && (
				<Badge variant="warning">{CONTROL_BLOCKED_HINT}</Badge>
			)}
		</span>
	);
}

function SearchResultRow({
	track,
	playing,
	disabled,
	onPlay,
}: {
	track: TrackSummary;
	playing: boolean;
	disabled: boolean;
	onPlay: (uri: string) => void;
}) {
	const meta = [track.author, track.isStream ? "스트림" : formatDuration(track.durationMs), track.sourceName ? prettySourceName(track.sourceName) : null]
		.filter(Boolean)
		.join(", ");
	return (
		<div className="flex min-w-0 items-center gap-3 rounded-row p-2 transition-colors duration-fast hover:bg-surface-2 pointer-coarse:active:bg-surface-2">
			{track.artworkUrl && isSafeArtworkUrl(track.artworkUrl) ? (
				<div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-control-inner">
					<Image src={track.artworkUrl} alt="" referrerPolicy="no-referrer" fill className="object-cover" sizes="48px" unoptimized />
				</div>
			) : (
				<div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control-inner bg-surface-1 text-muted-foreground">
					<ListMusic size={16} aria-hidden />
				</div>
			)}
			<div className="min-w-0 flex-1">
				{isPlayableUrl(track.uri) ? (
					<a
						href={track.uri}
						target="_blank"
						rel="noopener noreferrer"
						className="line-clamp-1 py-0.5 text-sm font-semibold text-foreground hover:text-primary-text hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors duration-fast"
					>
						{track.title}
					</a>
				) : (
					<p className="line-clamp-1 text-sm font-semibold text-foreground">{track.title}</p>
				)}
				<p className="truncate text-xs tabular-nums text-muted-foreground">{meta}</p>
			</div>
			<Button
				variant="ghost"
				size="icon-lg"
				className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
				icon={<Play size={15} />}
				onClick={() => onPlay(track.uri)}
				loading={playing}
				disabled={playing || disabled}
				aria-label={`${track.title} 재생`}
			/>
		</div>
	);
}

function playOutcomeToast(play: PlayerWebPlayOutcome | null): [string, string | undefined] {
	if (!play) return ["재생을 요청했어요.", undefined];
	const extra = play.count > 1 ? ` 외 ${play.count - 1}곡` : "";
	if (play.status === "started") return ["재생을 시작했어요.", `${play.title}${extra}`];
	const where = play.position ? ` · 대기열 ${play.position}번째` : "";
	return ["대기열에 추가했어요.", `${play.title}${extra}${where}`];
}

type PlayRequestResult = { ok: true; play: PlayerWebPlayOutcome | null } | { ok: false; error: string | null };

async function requestPlay(guildId: string, uri: string): Promise<PlayRequestResult> {
	try {
		const res = await fetch(`/api/servers/${guildId}/player/play`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ uri }),
		});
		const body = (await res.json().catch(() => null)) as { error?: string; play?: PlayerWebPlayOutcome | null } | null;
		return res.ok ? { ok: true, play: body?.play ?? null } : { ok: false, error: body?.error ?? null };
	} catch {
		return { ok: false, error: null };
	}
}

type SearchResult =
	| { kind: "tracks"; tracks: TrackSummary[] }
	| { kind: "failed"; message: string | null; network: boolean }
	| { kind: "aborted" };

async function requestSearch(guildId: string, query: string, signal: AbortSignal): Promise<SearchResult> {
	try {
		const res = await fetch(`/api/servers/${guildId}/player/search`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ query }),
			signal,
		});
		const body = (await res.json().catch(() => null)) as { tracks?: TrackSummary[]; error?: string; code?: string } | null;
		if (signal.aborted) return { kind: "aborted" };
		if (res.ok) return { kind: "tracks", tracks: body?.tracks ?? [] };
		if (body?.code === PLAYER_WEB_CODE_SEARCH_EMPTY) return { kind: "tracks", tracks: [] };
		return { kind: "failed", message: body?.error ?? null, network: false };
	} catch (err) {
		if (signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return { kind: "aborted" };
		return { kind: "failed", message: null, network: true };
	}
}

const RESULT_PAGE_SIZE = 8;

export default function WebPlayerSection({ guildId }: { guildId: string }) {
	const toast = useToast();
	const [query, setQuery] = useState("");
	const trimmedQuery = query.trim();
	const debouncedQuery = useDebounce(trimmedQuery, 400);
	const [searching, setSearching] = useState(false);
	const [results, setResults] = useState<TrackSummary[] | null>(null);
	const [visibleCount, setVisibleCount] = useState(RESULT_PAGE_SIZE);
	const { ref: moreRef, inView: moreInView } = useInView({ rootMargin: "0px 0px 120px 0px" });
	const [searchNotice, setSearchNotice] = useState<string | null>(null);
	const [playingUri, setPlayingUri] = useState<string | null>(null);
	const [addSheetOpen, setAddSheetOpen] = useState(false);
	const isDesktop = useMinWidth("sm");
	const playPendingRef = useRef(false);
	const searchAbortRef = useRef<AbortController | null>(null);
	const lastSearchedRef = useRef<string>("");
	const { data: voiceData } = useVoiceContext(guildId);
	const canPlay = voiceData?.voice ? voiceData.voice.canPlay : true;

	const showToastError = (message: string | null | undefined, fallback: string) => {
		toast.error(playerErrorMessage(message, fallback));
	};

	const playTrack = async (uri: string) => {
		if (playPendingRef.current) return;
		if (!canPlay) {
			showToastError("시루와 같은 음성 채널에 들어가면 곡을 추가할 수 있어요.", "지금은 곡을 추가할 수 없어요.");
			return;
		}
		playPendingRef.current = true;
		setPlayingUri(uri);
		const result = await requestPlay(guildId, uri);
		playPendingRef.current = false;
		setPlayingUri(null);
		if (result.ok) {
			const [title, description] = playOutcomeToast(result.play);
			toast.success(title, description);
		} else {
			showToastError(result.error, "재생을 시작하지 못했어요.");
		}
	};

	const runSearch = useCallback(
		async (targetQuery: string, options?: { notifyOnError?: boolean }) => {
			const trimmed = targetQuery.trim();
			if (!trimmed || isPlayableUrl(trimmed)) return;

			searchAbortRef.current?.abort();
			const controller = new AbortController();
			searchAbortRef.current = controller;
			lastSearchedRef.current = trimmed;
			setSearching(true);
			setSearchNotice(null);

			const result = await requestSearch(guildId, trimmed, controller.signal);
			if (searchAbortRef.current === controller) setSearching(false);
			if (result.kind === "aborted") return;
			if (result.kind === "tracks") {
				setResults(result.tracks);
				setVisibleCount(RESULT_PAGE_SIZE);
				return;
			}
			const message = result.network ? "검색을 처리하지 못했어요." : playerErrorMessage(result.message, "검색을 처리하지 못했어요.");
			if (!result.network) setResults(null);
			setSearchNotice(message);
			if (options?.notifyOnError) toast.error(message);
		},
		[guildId, toast],
	);

	useEffect(() => {
		if (!trimmedQuery || isPlayableUrl(trimmedQuery)) {
			searchAbortRef.current?.abort();
			lastSearchedRef.current = "";
			setSearching(false);
			setResults(null);
			setSearchNotice(null);
			return;
		}
		if (!debouncedQuery || isPlayableUrl(debouncedQuery)) return;
		if (!canPlay) return;
		if (lastSearchedRef.current === debouncedQuery) return;

		void runSearch(debouncedQuery, { notifyOnError: false });
	}, [canPlay, debouncedQuery, runSearch, trimmedQuery]);

	const totalResults = results?.length ?? 0;
	useEffect(() => {
		if (moreInView && visibleCount < totalResults) setVisibleCount((count) => count + RESULT_PAGE_SIZE);
	}, [moreInView, totalResults, visibleCount]);

	useEffect(() => {
		return () => {
			searchAbortRef.current?.abort();
		};
	}, []);

	const handleSubmit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (!trimmedQuery) return;

		if (isPlayableUrl(trimmedQuery)) {
			await playTrack(trimmedQuery);
			return;
		}

		await runSearch(trimmedQuery, { notifyOnError: true });
	};

	const handleHistoryPlay = async (track: PlayerTrack) => {
		await playTrack(track.url);
	};

	const isUrl = isPlayableUrl(trimmedQuery);
	const isTypingDebounce = Boolean(trimmedQuery && !isUrl && canPlay && trimmedQuery !== debouncedQuery);
	const showLoading = searching || isTypingDebounce;

	const searchForm = (
		<>
			<form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-center">
			<div className="flex min-w-0 flex-1 items-center gap-2">
			<InputGroup className="h-9 min-w-0 flex-1 pointer-coarse:h-11">
				<InputGroupAddon>
					<Search size={16} aria-hidden />
				</InputGroupAddon>
				<InputGroupInput
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder="곡 제목, 아티스트 또는 링크"
					aria-label="재생할 곡 검색어"
					maxLength={200}
				/>
				<InputGroupAddon align="inline-end">
					{showLoading ? (
						<span role="status" className="inline-flex">
							<Loader2 size={16} className="animate-spin text-muted-foreground" aria-hidden />
							<span className="sr-only">검색 중</span>
						</span>
					) : query ? (
						<InputGroupButton size="icon-xs" onClick={() => setQuery("")} aria-label="검색어 지우기">
							<X size={14} aria-hidden />
						</InputGroupButton>
					) : null}
				</InputGroupAddon>
			</InputGroup>
			<span className="shrink-0 sm:hidden">
				<VoiceStatusBadge guildId={guildId} compact />
			</span>
			</div>
			{isUrl && (
				<Button type="submit" className="pointer-coarse:min-h-11" loading={playingUri !== null} disabled={playingUri !== null}>
					바로 재생
				</Button>
			)}
		</form>

		<PlaylistPlayPicker guildId={guildId} canPlay={canPlay} />

		{!canPlay && (
			<p className="rounded-row bg-surface-2 px-4 py-3 text-sm text-muted-foreground">
				시루와 같은 음성 채널에 들어가면 검색 결과에서 바로 재생할 수 있어요.</p>
		)}
		{searchNotice && (
			<p className="rounded-row bg-surface-2 px-4 py-3 text-sm text-muted-foreground" role="status">
				{searchNotice}
			</p>
		)}

		</>
	);

	const searchResults = (
		<>
		{!results && showLoading && (
			<div className="space-y-2" role="status" aria-label="검색 중">
				{Array.from({ length: 6 }, (_, i) => (
					<div key={i} className="flex items-center gap-3 p-2">
						<SkeletonLine width="48px" height="h-12" />
						<div className="flex-1 space-y-2">
							<SkeletonLine width="60%" height="h-4" />
							<SkeletonLine width="35%" height="h-3" />
						</div>
					</div>
				))}
			</div>
		)}
		{results && (
			<div className="space-y-2" aria-live="polite">
					{results.length > 0 && (
						<p className="text-xs font-medium text-muted-foreground">검색 결과 {results.length}곡</p>
					)}
				{results.length === 0 ? (
					<EmptyState
						icon={ListMusic}
						size="sm"
						title="검색 결과가 없어요. 다른 이름으로 검색해 주세요."
					/>
				) : (
					<div className="space-y-0.5 sm:max-h-[28rem] sm:overflow-y-auto sm:scrollbar-none">
						{results.slice(0, visibleCount).map((track, index) => (
						<SearchResultRow
							key={`${track.uri}-${index}`}
							track={track}
							playing={playingUri === track.uri}
							disabled={playingUri !== null}
							onPlay={playTrack}
						/>
						))}
						{visibleCount < results.length && <div ref={moreRef} aria-hidden className="h-6" />}
						</div>
				)}
			</div>
		)}
		</>
	);

	// Only the trigger goes into the live panel, so typing in the sheet's search never re-renders the player.
	const addSheetTrigger = (
		<button
			type="button"
			aria-haspopup="dialog"
			aria-expanded={addSheetOpen}
			onClick={() => setAddSheetOpen(true)}
			className="flex min-h-14 w-full items-center gap-3 rounded-control bg-surface-2 px-3 py-2 text-left transition-[background-color,transform] duration-fast hover:bg-surface-3 active:scale-[0.99] sm:hidden"
		>
			<Search size={16} aria-hidden className="shrink-0 text-muted-foreground" />
			<span className="min-w-0 flex-1 text-sm font-semibold text-foreground">곡 추가</span>
			<VoiceStatusBadge guildId={guildId} compact />
			<ChevronRight size={16} aria-hidden className="shrink-0 text-muted-foreground" />
		</button>
	);

	const supportPane = (
		<div className="flex min-w-0 flex-col gap-(--pane-gap)">
			<Card padding="lg" className="min-w-0 max-sm:hidden">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<h2 className="text-base font-semibold text-foreground">곡 검색</h2>
					<VoiceStatusBadge guildId={guildId} />
				</div>

				{isDesktop && searchForm}
				{isDesktop && searchResults}
			</Card>

			{isDesktop && <PlayerClient guildId={guildId} onPlay={handleHistoryPlay} playingUrl={playingUri} />}
		</div>
	);

	return (
		<>
			<SupportingPaneLayout
				className="items-start"
				supportLabel="곡 검색과 재생 기록"
				main={<PlayerLiveTab guildId={guildId} compact leading={addSheetTrigger} />}
				support={supportPane}
			/>
			<Sheet open={addSheetOpen} onOpenChange={setAddSheetOpen}>
				<SheetContent side="bottom" className="data-[side=bottom]:h-[85dvh] gap-0 overflow-hidden rounded-t-dialog">
					<SheetHeader className="shrink-0 px-4 pt-5 pb-3">
						<SheetTitle>곡 추가</SheetTitle>
					</SheetHeader>
					<div className="flex shrink-0 flex-col gap-3 px-4 pb-3 pt-1">{searchForm}</div>
					<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
						{searchResults}
						{!trimmedQuery && <PlayerClient guildId={guildId} onPlay={handleHistoryPlay} playingUrl={playingUri} />}
					</div>
				</SheetContent>
			</Sheet>
		</>
	);
}
