"use client";

import { useState } from "react";
import { PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS, type PlayerWebPlayOutcome } from "@sirubot/utils/playerWeb";
import { formatDuration } from "@sirubot/utils/time";
import { ArrowLeft, Play } from "lucide-react";

import { CheckBoxIcon } from "@/components/motion/check-box-icon";
import { PlaylistCover } from "@/components/playlists/playlist-cover";
import { Button } from "@/components/ui/button";
import { SkeletonLine } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { playerErrorMessage } from "@/lib/player-error";
import { FAVORITES_PLAYLIST_NAME } from "@/lib/playlist-constants";
import { useAuthedSWR } from "@/lib/swr";
import type { Playlist, PlaylistDetailResponse, Track } from "@/types/playlist";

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

export function usePlaylistPlay({ guildId, canPlay, blockedReason, active }: { guildId: string; canPlay: boolean; blockedReason: string | null; active: boolean }) {
	const toast = useToast();
	const [picking, setPicking] = useState<Playlist | null>(null);
	const [selection, setSelection] = useState<{ playlistId: string | null; ids: ReadonlySet<string> }>({ playlistId: null, ids: new Set() });
	const [pendingKey, setPendingKey] = useState<string | null>(null);

	const list = useAuthedSWR<{ playlists: Playlist[] }>(active ? "/api/playlists" : null, "/playlists");
	const detail = useAuthedSWR<PlaylistDetailResponse>(active && picking ? `/api/playlists/${picking.id}` : null, "/playlists");

	const selected: ReadonlySet<string> = picking && selection.playlistId === picking.id ? selection.ids : new Set();
	const tracks = detail.data?.tracks ?? [];
	const select = (ids: ReadonlySet<string>) => setSelection({ playlistId: picking?.id ?? null, ids });

	const play = async (playlist: Playlist, trackIds?: string[]) => {
		if (pendingKey) return;
		if (!canPlay) {
			toast.error(playerErrorMessage(blockedReason, "지금은 곡을 추가할 수 없어요."));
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
		toast.success(result.play?.status === "queued" ? "대기열에 추가했어요." : "재생을 시작했어요.", count ? `${playlist.name}, ${count}곡` : playlist.name);
		if (trackIds) {
			setPicking(null);
			setSelection({ playlistId: null, ids: new Set() });
		}
	};

	const limit = Math.min(tracks.length, PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS);
	const allSelected = tracks.length > 0 && selected.size === limit;

	return {
		blockedReason,
		list,
		detail,
		picking,
		selected,
		pendingKey,
		tracks,
		allSelected,
		open: setPicking,
		back: () => setPicking(null),
		play,
		playSelected: () => {
			if (picking) void play(picking, tracks.filter((track) => selected.has(track.id)).map((track) => track.id));
		},
		toggle: (track: Track) => {
			const next = new Set(selected);
			if (next.has(track.id)) next.delete(track.id);
			else next.add(track.id);
			select(next);
		},
		toggleAll: () => select(allSelected ? new Set() : new Set(tracks.slice(0, PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS).map((track) => track.id))),
	};
}

export type PlaylistPlayFlow = ReturnType<typeof usePlaylistPlay>;

const skeleton = (
	<div role="status" aria-label="불러오는 중" className="space-y-2">
		{[0, 1, 2].map((i) => (
			<SkeletonLine key={i} width="100%" height="h-14" />
		))}
	</div>
);

function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
	return (
		<div className="flex flex-col items-center gap-2 py-6">
			<p className="text-sm text-destructive">{message}</p>
			<Button variant="secondary" size="sm" onClick={onRetry}>다시 시도</Button>
		</div>
	);
}

export function PlaylistPickHeader({ flow }: { flow: PlaylistPlayFlow }) {
	if (!flow.picking) return null;
	return (
		<div className="-mx-2 flex items-center gap-1">
			<Button variant="ghost" size="icon-sm" className="shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11" icon={<ArrowLeft size={16} aria-hidden />} onClick={flow.back} aria-label="플레이리스트 목록으로" />
			<p className="min-w-0 flex-1 truncate text-base font-semibold text-foreground">{flow.picking.name}</p>
			<Button variant="ghost" size="sm" className="shrink-0 pointer-coarse:min-h-11" disabled={flow.tracks.length === 0} onClick={flow.toggleAll}>
				{flow.allSelected ? "선택 해제" : "모두 선택"}
			</Button>
		</div>
	);
}

export function PlaylistPlaySelectedButton({ flow }: { flow: PlaylistPlayFlow }) {
	if (!flow.picking) return null;
	return (
		<Button
			variant="primary"
			className="w-full pointer-coarse:min-h-11"
			icon={<Play size={14} aria-hidden />}
			loading={flow.pendingKey === `${flow.picking.id}:picked`}
			disabled={flow.selected.size === 0 || flow.blockedReason !== null || Boolean(flow.pendingKey)}
			onClick={flow.playSelected}
		>
			선택한 {flow.selected.size}곡 재생
		</Button>
	);
}

export function PlaylistPlayPanel({ flow }: { flow: PlaylistPlayFlow }) {
	if (!flow.picking) {
		const playlists = (flow.list.data?.playlists ?? []).filter((playlist) => (playlist._count?.tracks ?? 0) > 0);
		if (flow.list.isLoading) return skeleton;
		if (flow.list.error) return <LoadFailed message="플레이리스트를 불러오지 못했어요." onRetry={() => void flow.list.mutate()} />;
		if (playlists.length === 0) {
			return <p className="py-6 text-center text-sm text-muted-foreground">재생할 수 있는 플레이리스트가 없어요. 곡이 담긴 플레이리스트를 먼저 만들어 주세요.</p>;
		}
		return (
			<div className="space-y-2">
				<ul className="-mx-2 space-y-0.5">
					{playlists.map((playlist) => (
						<li key={playlist.id} className="flex min-w-0 items-center gap-1 rounded-row px-2 py-2 transition-colors duration-fast hover:bg-surface-2">
							<PlaylistCover covers={playlist.covers} favorites={playlist.name === FAVORITES_PLAYLIST_NAME} className="mr-2 size-10" />
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-semibold text-foreground">{playlist.name}</p>
								<p className="text-xs tabular-nums text-muted-foreground">{playlist._count?.tracks ?? 0}곡</p>
							</div>
							<Button variant="ghost" size="sm" className="shrink-0 pointer-coarse:min-h-11" disabled={Boolean(flow.pendingKey)} onClick={() => flow.open(playlist)}>
								곡 선택
							</Button>
							<Button variant="ghost" size="sm" className="shrink-0 font-bold pointer-coarse:min-h-11" loading={flow.pendingKey === playlist.id} disabled={flow.blockedReason !== null || Boolean(flow.pendingKey)} onClick={() => void flow.play(playlist)}>
								전체 재생
							</Button>
						</li>
					))}
				</ul>
				<p className="text-xs text-muted-foreground">
					전체 재생은 앞에서 {PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS}곡까지 추가해요. 첫 곡부터 재생하고 나머지는 뒤에서 이어 붙여요.
				</p>
			</div>
		);
	}

	if (flow.detail.isLoading) return skeleton;
	if (flow.detail.error) return <LoadFailed message="곡 목록을 불러오지 못했어요." onRetry={() => void flow.detail.mutate()} />;

	return (
		<ul className="-mx-2 space-y-0.5">
			{flow.tracks.map((track) => {
				const checked = flow.selected.has(track.id);
				const blocked = !checked && flow.selected.size >= PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS;
				return (
					<li key={track.playlistTrackId}>
						<label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-row px-2 py-2 transition-colors duration-fast hover:bg-surface-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
							<input type="checkbox" className="peer sr-only" checked={checked} disabled={blocked} onChange={() => flow.toggle(track)} />
							<CheckBoxIcon checked={checked} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
							<span className="min-w-0 flex-1">
								<span className="block truncate text-sm font-semibold text-foreground">{track.title}</span>
								<span className="block truncate text-xs text-muted-foreground">{track.artist}</span>
							</span>
							<span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatDuration(track.duration)}</span>
						</label>
					</li>
				);
			})}
		</ul>
	);
}
