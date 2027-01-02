"use client";

import { useState } from "react";
import { PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS, type PlayerWebPlayOutcome } from "@sirubot/utils/playerWeb";
import { formatDuration } from "@sirubot/utils/time";
import { ArrowLeft, ListMusic, Play } from "lucide-react";

import { CheckBoxIcon } from "@/components/motion/check-box-icon";
import { Button } from "@/components/ui/button";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { SkeletonLine } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { playerErrorMessage } from "@/lib/player-error";
import { useAuthedSWR } from "@/lib/swr";
import type { Playlist, PlaylistDetailResponse, Track } from "@/types/playlist";

interface PlaylistPlayPickerProps {
	guildId: string;
	canPlay: boolean;
}

async function requestPlayPlaylist(guildId: string, playlistId: string, trackIds?: string[]): Promise<{ ok: true; play: PlayerWebPlayOutcome | null } | { ok: false; error: string | null }> {
	try {
		const res = await fetch(`/api/servers/${guildId}/player/play-playlist`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ playlistId, ...(trackIds ? { trackIds } : {}) }),
		});
		const body = (await res.json().catch(() => null)) as { error?: string; play?: PlayerWebPlayOutcome | null } | null;
		return res.ok ? { ok: true, play: body?.play ?? null } : { ok: false, error: body?.error ?? null };
	} catch {
		return { ok: false, error: null };
	}
}

export function PlaylistPlayPicker({ guildId, canPlay }: PlaylistPlayPickerProps) {
	const toast = useToast();
	const [open, setOpen] = useState(false);
	const [picking, setPicking] = useState<Playlist | null>(null);
	const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
	const [pendingKey, setPendingKey] = useState<string | null>(null);

	const { data: listData, error: listError, isLoading: listLoading, mutate: mutateList } = useAuthedSWR<{ playlists: Playlist[] }>(open ? "/api/playlists" : null, "/playlists");
	const { data: detail, error: detailError, isLoading: detailLoading, mutate: mutateDetail } = useAuthedSWR<PlaylistDetailResponse>(
		open && picking ? `/api/playlists/${picking.id}` : null,
		"/playlists",
	);

	const playlists = (listData?.playlists ?? []).filter((playlist) => (playlist._count?.tracks ?? 0) > 0);
	const tracks = detail?.tracks ?? [];

	const close = () => {
		setOpen(false);
		setPicking(null);
		setSelected(new Set());
	};

	const play = async (playlist: Playlist, trackIds?: string[]) => {
		if (pendingKey) return;
		if (!canPlay) {
			toast.error(playerErrorMessage("시루와 같은 음성 채널에 들어가면 곡을 추가할 수 있어요.", "지금은 곡을 추가할 수 없어요."));
			return;
		}
		setPendingKey(trackIds ? `${playlist.id}:picked` : playlist.id);
		const result = await requestPlayPlaylist(guildId, playlist.id, trackIds);
		setPendingKey(null);
		if (!result.ok) {
			toast.error(playerErrorMessage(result.error, "플레이리스트를 재생하지 못했어요."));
			return;
		}
		const count = result.play?.count;
		toast.success(result.play?.status === "queued" ? "대기열에 추가했어요." : "재생을 시작했어요.", count ? `${playlist.name} · ${count}곡` : playlist.name);
		close();
	};

	const toggle = (track: Track) =>
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(track.id)) next.delete(track.id);
			else next.add(track.id);
			return next;
		});

	const allSelected = tracks.length > 0 && selected.size === Math.min(tracks.length, PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS);
	const toggleAll = () =>
		setSelected(allSelected ? new Set() : new Set(tracks.slice(0, PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS).map((track) => track.id)));

	const skeleton = (
		<div role="status" aria-label="불러오는 중" className="space-y-1.5">
			{[0, 1, 2].map((i) => (
				<SkeletonLine key={i} width="100%" height="h-12" className="rounded-card" />
			))}
		</div>
	);

	const listView = (
		<div className="flex min-h-0 flex-col gap-1.5">
			{listLoading ? (
				skeleton
			) : listError ? (
				<div className="flex flex-col items-center gap-2 py-6">
					<p className="text-sm text-destructive">플레이리스트를 불러오지 못했어요.</p>
					<Button variant="secondary" size="sm" onClick={() => void mutateList()}>다시 시도</Button>
				</div>
			) : playlists.length === 0 ? (
				<p className="py-6 text-center text-sm text-muted-foreground">재생할 수 있는 플레이리스트가 없어요. 곡이 담긴 플레이리스트를 먼저 만들어 주세요.</p>
			) : (
				playlists.map((playlist) => (
					<div key={playlist.id} className="flex min-w-0 items-center gap-2 rounded-card bg-surface-2 p-2 pl-3">
						<div className="min-w-0 flex-1">
							<p className="truncate text-sm font-semibold text-foreground">{playlist.name}</p>
							<p className="text-2xs text-muted-foreground">{playlist._count?.tracks ?? 0}곡</p>
						</div>
						<Button variant="ghost" size="sm" disabled={Boolean(pendingKey)} onClick={() => setPicking(playlist)}>
							곡 선택
						</Button>
						<Button variant="secondary" size="sm" className="shrink-0 font-bold" loading={pendingKey === playlist.id} disabled={Boolean(pendingKey)} onClick={() => void play(playlist)}>
							전체 재생
						</Button>
					</div>
				))
			)}
		</div>
	);

	const pickView = picking && (
		<div className="flex min-h-0 flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				<Button variant="ghost" size="sm" className="min-w-0 max-w-full flex-1 shrink justify-start" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => { setPicking(null); setSelected(new Set()); }}>
					<span className="min-w-0 truncate">{picking.name}</span>
				</Button>
				<Button variant="ghost" size="sm" className="shrink-0" disabled={tracks.length === 0} onClick={toggleAll}>
					{allSelected ? "선택 해제" : "모두 선택"}
				</Button>
			</div>
			{detailLoading ? (
				skeleton
			) : detailError ? (
				<div className="flex flex-col items-center gap-2 py-6">
					<p className="text-sm text-destructive">곡 목록을 불러오지 못했어요.</p>
					<Button variant="secondary" size="sm" onClick={() => void mutateDetail()}>다시 시도</Button>
				</div>
			) : (
				<ul className="space-y-1">
					{tracks.map((track) => {
						const checked = selected.has(track.id);
						const blocked = !checked && selected.size >= PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS;
						return (
							<li key={track.playlistTrackId}>
								<label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-card px-2 py-1.5 transition-colors duration-fast hover:bg-surface-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
									<input type="checkbox" className="peer sr-only" checked={checked} disabled={blocked} onChange={() => toggle(track)} />
									<CheckBoxIcon checked={checked} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
									<span className="min-w-0 flex-1">
										<span className="block truncate text-xs font-semibold text-foreground">{track.title}</span>
										<span className="block truncate text-2xs text-muted-foreground">{track.artist}</span>
									</span>
									<span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{formatDuration(track.duration)}</span>
								</label>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);

	return (
		<>
			<Button variant="secondary" size="sm" icon={<ListMusic size={14} aria-hidden />} className="w-full sm:w-auto" onClick={() => setOpen(true)}>
				내 플레이리스트에서 재생
			</Button>
			<ResponsiveModal
				open={open}
				onOpenChange={(isOpen) => { if (!isOpen && !pendingKey) close(); }}
				title={picking ? "곡 선택 재생" : "내 플레이리스트에서 재생"}
				dialogClassName="sm:max-w-md"
				footer={
					<>
						<Button variant="secondary" size="sm" className="w-full sm:w-auto" disabled={Boolean(pendingKey)} onClick={close}>
							닫기
						</Button>
						{picking && (
							<Button
								variant="primary"
								size="sm"
								icon={<Play size={14} aria-hidden />}
								loading={pendingKey === `${picking.id}:picked`}
								disabled={selected.size === 0 || Boolean(pendingKey)}
								onClick={() => void play(picking, tracks.filter((track) => selected.has(track.id)).map((track) => track.id))}
							>
								선택한 {selected.size}곡 재생
							</Button>
						)}
					</>
				}
			>
				<div className="flex h-[min(420px,55dvh)] min-h-0 flex-col gap-2 overflow-y-auto overflow-x-hidden px-0.5 py-1">
					{picking ? pickView : listView}
					{!picking && playlists.length > 0 && (
						<p className="px-1 text-2xs text-muted-foreground">
							전체 재생은 앞에서 {PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS}곡까지 추가해요. 첫 곡부터 재생하고 나머지는 뒤에서 이어 붙여요.</p>
					)}
				</div>
			</ResponsiveModal>
		</>
	);
}
