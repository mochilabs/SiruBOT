"use client";

import { Clock, Edit, GripVertical, Heart, Music, Plus, Settings, Trash2 } from "lucide-react";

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

interface PlaylistDetailHeaderProps {
  playlist: Playlist;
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
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:flex md:flex-row md:justify-between md:gap-3">
        <div className="min-w-0 flex-1 max-md:contents">
          <div className="flex items-center gap-3 max-md:col-start-1 max-md:row-start-1">
            <h2 className="flex min-w-0 items-center gap-2 break-words text-xl font-bold tracking-tight text-foreground lg:text-2xl">
              {playlist.name === FAVORITES_PLAYLIST_NAME ? (
                <Heart size={24} className="shrink-0 text-primary-text" />
              ) : (
                <Music size={24} className="shrink-0 text-primary-text" />
              )}
              {playlist.name}
            </h2>
          </div>
          <div className="mt-1.5 space-y-1 max-md:col-span-2 max-md:mt-0">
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
              <div className="h-1 w-1 rounded-full bg-border max-md:hidden" aria-hidden />
              <span className="flex items-center gap-1 max-md:hidden">
                <GripVertical size={13} className="text-muted-foreground" aria-hidden />
                드래그하거나 길게 눌러 순서 변경 (키보드는 Alt+↑/↓)
              </span>
            </div>
            {playlist.description && (
              <p className="break-keep text-xs font-medium text-muted-foreground">{playlist.description}</p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 max-md:col-start-2 max-md:row-start-1">
          {playlist.name !== FAVORITES_PLAYLIST_NAME && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="secondary" size="sm" className="px-3.5 font-bold">
                    <Settings size={16} className="mr-2 opacity-70" />
                    설정
                  </Button>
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
                    플레이리스트 삭제
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {hasTracks && (
            <Button variant="secondary" size="sm" aria-pressed={selecting} onClick={onToggleSelecting} className="px-3.5 font-bold">
              {selecting ? "선택 취소" : "선택"}
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onOpenAddTrack} className="px-4 font-bold">
            <Plus size={16} className="mr-1.5" />
            곡 추가
          </Button>
        </div>
      </div>
    </Card>
  );
}
