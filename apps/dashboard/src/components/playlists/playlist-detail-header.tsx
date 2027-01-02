"use client";

import { Clock, Edit, MoreHorizontal, Music, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FAVORITES_PLAYLIST_NAME } from "@/lib/playlist-constants";
import type { Playlist } from "@/types/playlist";

import { PlaylistCover } from "./playlist-cover";

interface PlaylistDetailHeaderProps {
  playlist: Playlist;
  covers: string[];
  stats: { count: number; duration: number };
  hasTracks: boolean;
  selecting: boolean;
  formatTotalDuration: (ms: number) => string;
  onToggleSelecting: () => void;
  onOpenEdit: (playlist: Playlist) => void;
  onOpenDelete: (id: string, name: string) => void;
  onOpenAddTrack: () => void;
}

export function PlaylistDetailHeader({
  playlist,
  covers,
  stats,
  hasTracks,
  selecting,
  formatTotalDuration,
  onToggleSelecting,
  onOpenEdit,
  onOpenDelete,
  onOpenAddTrack,
}: PlaylistDetailHeaderProps) {
  return (
    <Card padding="md">
      <div className="flex flex-wrap items-center justify-between gap-3 md:flex-nowrap">
        <div className="flex min-w-48 flex-1 items-center gap-4">
          <PlaylistCover covers={covers} favorites={playlist.name === FAVORITES_PLAYLIST_NAME} className="size-20 rounded-card sm:size-24" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <h2 className="flex min-w-0 items-center gap-2 text-xl font-bold tracking-tight text-foreground lg:text-2xl">
                <span className="min-w-0 break-words">{playlist.name}</span>
              </h2>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-muted-foreground">
                <div className="flex items-center gap-1.5 font-bold">
                  <Music size={14} className="text-primary-text" />
                  <span>{stats.count}곡</span>
                </div>
                <div className="h-1 w-1 rounded-full bg-border" aria-hidden />
                <div className="flex items-center gap-1.5 font-bold">
                  <Clock size={14} className="text-primary-text" />
                  <span>{formatTotalDuration(stats.duration)}</span>
                </div>
              </div>
              {playlist.description && (
                <p className="break-keep text-xs font-medium text-muted-foreground">{playlist.description}</p>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 max-md:w-full">
          {hasTracks && (
            <Button variant="secondary" size="sm" aria-pressed={selecting} onClick={onToggleSelecting} className="px-3.5 font-bold">
              {selecting ? "선택 취소" : "선택"}
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onOpenAddTrack} icon={<Plus size={16} aria-hidden />} className="px-4 font-bold">
            곡 추가
          </Button>
          {playlist.name !== FAVORITES_PLAYLIST_NAME && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ml-auto text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                    icon={<MoreHorizontal size={18} aria-hidden />}
                    aria-label="플레이리스트 메뉴"
                  />
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={() => onOpenEdit(playlist)}>
                    <Edit size={14} />
                    정보 수정
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => onOpenDelete(playlist.id, playlist.name)}>
                    <Trash2 size={14} />
                    플레이리스트 지우기
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </Card>
  );
}
