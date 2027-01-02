"use client";

import { formatDuration } from "@sirubot/utils/time";
import { ArrowDown, ArrowUp, ExternalLink, GripVertical, MoreHorizontal, Music, Trash2 } from "lucide-react";

import { CheckBoxIcon } from "@/components/motion/check-box-icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SafeArtwork } from "@/components/ui/safe-artwork";
import type { Track } from "@/types/playlist";

interface PlaylistTrackRowProps {
  track: Track;
  idx: number;
  totalTracks: number;
  height: number;
  startY: number;
  selecting: boolean;
  selected: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  reordering: boolean;
  onToggleSelect: (idx: number, shiftKey: boolean) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (position: number, title: string) => void;
  onDragStart: (e: React.DragEvent, idx: number) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, idx: number) => void;
  onDragEnd: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
}

export function PlaylistTrackRow({
  track,
  idx,
  totalTracks,
  height,
  startY,
  selecting,
  selected,
  isDragging,
  isDragOver,
  reordering,
  onToggleSelect,
  onMove,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onKeyDown,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
}: PlaylistTrackRowProps) {
  return (
    <div
      className={`absolute left-0 top-0 flex w-full items-center gap-2 border-b border-border-subtle px-3 py-1.5 transition-colors hover:bg-surface-2/50 md:gap-0 md:px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${selecting ? "cursor-pointer select-none" : ""} ${selected ? "bg-accent text-accent-foreground" : ""} ${isDragging ? "bg-accent/50 opacity-50" : ""} ${isDragOver ? "bg-accent ring-1 ring-inset ring-primary-control" : ""}`}
      style={{ height: `${height}px`, transform: `translateY(${startY}px)` }}
      draggable={!selecting}
      onClick={(e) => {
        // 행 안의 링크·버튼·체크박스는 각자 동작해요
        if (selecting && !(e.target as Element).closest("a, button, input, label")) onToggleSelect(idx, e.shiftKey);
      }}
      tabIndex={0}
      onDragStart={(e) => onDragStart(e, idx)}
      onDragOver={onDragOver}
      onDragEnter={(e) => e.preventDefault()}
      onDrop={(e) => onDrop(e, idx)}
      onDragEnd={onDragEnd}
      onKeyDown={selecting ? undefined : onKeyDown}
      onTouchStart={selecting ? undefined : onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
      role="listitem"
    >
      <div className="flex w-5 shrink-0 select-none items-center justify-center md:w-10">
        {selecting ? (
          <label className="flex min-h-9 cursor-pointer items-center justify-center pointer-coarse:min-h-11">
            <input
              type="checkbox"
              className="peer sr-only"
              aria-label={`${track.title} 선택`}
              checked={selected}
              onChange={() => {}}
              onClick={(e) => onToggleSelect(idx, e.shiftKey)}
            />
            <CheckBoxIcon checked={selected} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
          </label>
        ) : (
          <GripVertical
            size={16}
            className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
            aria-hidden
          />
        )}
      </div>
      <span className="w-4 shrink-0 text-center text-2xs font-bold tabular-nums text-muted-foreground md:hidden">
        {idx + 1}
      </span>

      <div className="flex min-w-0 flex-1 items-center gap-2.5 md:gap-3">
        <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-control-inner border border-border/40 bg-muted/30 md:h-10 md:w-10">
          <SafeArtwork
            src={track.thumbnail}
            alt=""
            className="h-full w-full"
            fallback={
              <div className="flex h-full w-full items-center justify-center">
                <Music size={16} className="text-muted-foreground" aria-hidden />
              </div>
            }
          />
        </div>
        <div className="min-w-0 flex-1">
          {/^https?:\/\//i.test(track.url ?? "") ? (
            <a
              href={track.url!}
              target="_blank"
              rel="noopener noreferrer"
              className="mb-0.5 block truncate text-sm font-medium leading-tight text-foreground underline-offset-2 transition-colors duration-fast hover:text-primary-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {track.title}
            </a>
          ) : (
            <p className="mb-0.5 truncate text-sm font-medium leading-tight text-foreground">{track.title}</p>
          )}

          <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground md:hidden">
            <span className="truncate">{track.artist}</span>
            <span className="h-0.5 w-0.5 shrink-0 rounded-full bg-border" />
            <span className="shrink-0 tabular-nums">{formatDuration(track.duration)}</span>
          </p>
        </div>
      </div>

      <div className="hidden w-32 shrink-0 truncate px-2 text-sm font-medium text-muted-foreground md:block">
        {track.artist}
      </div>

      <div className="hidden w-24 shrink-0 text-right text-sm font-medium tabular-nums text-muted-foreground md:block">
        {formatDuration(track.duration)}
      </div>

      <div className="ml-1 flex shrink-0 items-center justify-center md:ml-4 md:w-12">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`${track.title} 트랙 메뉴`}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                className="text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              >
                <MoreHorizontal size={16} />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              {/^https?:\/\//i.test(track.url ?? "") && (
                <DropdownMenuItem render={<a href={track.url!} target="_blank" rel="noopener noreferrer" />}>
                  <ExternalLink size={14} />
                  {track.source === "youtube" ? "유튜브에서 열기" : "원본 링크 열기"}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem disabled={reordering || idx === 0} onClick={() => onMove(idx, idx - 1)}>
                <ArrowUp size={14} />
                위로 이동
              </DropdownMenuItem>
              <DropdownMenuItem disabled={reordering || idx === totalTracks - 1} onClick={() => onMove(idx, idx + 1)}>
                <ArrowDown size={14} />
                아래로 이동
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => onRemove(track.position, track.title)}>
                <Trash2 size={14} />
                곡 빼기
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
