"use client";

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { FAVORITES_PLAYLIST_NAME } from "@/lib/playlist-constants";
import type { Playlist } from "@/types/playlist";

interface PlaylistSelectMobileProps {
	playlists: Playlist[];
	activePlaylistId: string | null;
	onSelect: (id: string) => void;
	onCreateNew: () => void;
}

export function PlaylistSelectMobile({ playlists, activePlaylistId, onSelect, onCreateNew }: PlaylistSelectMobileProps) {
	const favorited = playlists[0]?.name === FAVORITES_PLAYLIST_NAME ? playlists.slice(0, 1) : [];
	const customs = favorited.length ? playlists.slice(1) : playlists;
	const label = (playlist: Playlist) => `${playlist.name}, ${playlist._count?.tracks ?? 0}곡`;

	return (
		<div className="flex w-full items-center gap-2 lg:hidden">
			<div className="min-w-0 flex-1">
				<Select value={activePlaylistId ?? ""} onValueChange={(value: string | null) => { if (value) onSelect(value); }}>
					<SelectTrigger className="w-full max-sm:h-11">
						{/* Base UI Select.Value는 items/children 함수가 없으면 raw value(UUID)를 그대로 표시한다. */}
						<SelectValue placeholder="플레이리스트 선택...">
							{(value: string) => {
								if (!value) return "플레이리스트 선택...";
								const selected = playlists.find((p) => p.id === value);
								return selected ? label(selected) : value;
							}}
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						{favorited.length > 0 && (
							<SelectGroup>
								<SelectLabel>즐겨찾기</SelectLabel>
								{favorited.map((playlist) => (
									<SelectItem key={playlist.id} value={playlist.id}>{label(playlist)}</SelectItem>
								))}
							</SelectGroup>
						)}
						{customs.length > 0 && (
							<SelectGroup>
								<SelectLabel>내 목록</SelectLabel>
								{customs.map((playlist) => (
									<SelectItem key={playlist.id} value={playlist.id}>{label(playlist)}</SelectItem>
								))}
							</SelectGroup>
						)}
					</SelectContent>
				</Select>
			</div>
			<Button variant="icon" size="icon" onClick={onCreateNew} aria-label="새 플레이리스트">
				<Plus size={16} />
			</Button>
		</div>
	);
}
