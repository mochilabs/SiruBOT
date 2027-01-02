"use client";

import { useRef, useState } from "react";
import { PLAYLIST_COVER_SCAN, playlistCovers } from "@sirubot/utils/playlistCover";
import { type Virtualizer } from "@tanstack/react-virtual";
import { Music, Plus, Trash2 } from "lucide-react";

import { ErrorPanel } from "@/components/error-panel";
import { CheckBoxIcon } from "@/components/motion/check-box-icon";
import { EmptyState } from "@/components/primitives/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonLine } from "@/components/ui/skeleton";
import type { Playlist, Track } from "@/types/playlist";

import { PlaylistDetailHeader } from "./playlist-detail-header";
import { PlaylistTrackRow } from "./playlist-track-row";
import { usePlaylistTouchReorder } from "./use-playlist-touch-reorder";

export interface PlaylistDetailProps {
  playlist: {
    active: Playlist | null;
    tracks: Track[];
    loading: boolean;
    error?: unknown;
    onRetry?: () => void;
    stats: { count: number; duration: number };
    formatTotalDuration: (ms: number) => string;
  };
  actions: {
    onOpenEdit: (playlist: Playlist) => void;
    onOpenDelete: (id: string, name: string) => void;
    onOpenAddTrack: () => void;
    onRemoveTrack: (position: number, title: string) => void;
    onRemoveTracks: (playlistTrackIds: string[]) => void;
  };
  drag: {
    draggedIdx: number | null;
    reordering?: boolean;
    onStart: (e: React.DragEvent, idx: number) => void;
    onOver: (e: React.DragEvent) => void;
    onDrop: (e: React.DragEvent, idx: number) => void;
    onEnd: () => void;
  };
  virtual: {
    parentRef: React.RefObject<HTMLDivElement | null>;
    rowVirtualizer: Virtualizer<HTMLDivElement, Element>;
  };
}

export function PlaylistDetail({ playlist, actions, drag, virtual }: PlaylistDetailProps) {
  const { active: activePlaylist, tracks, loading: detailLoading, error: detailError, onRetry: onRetryDetail, stats, formatTotalDuration } = playlist;
  const { onOpenEdit, onOpenDelete, onOpenAddTrack, onRemoveTrack, onRemoveTracks } = actions;
  const { draggedIdx, reordering = false, onStart: onDragStart, onOver: onDragOver, onDrop, onEnd: onDragEnd } = drag;
  const { parentRef, rowVirtualizer } = virtual;

  const headerRef = useRef<HTMLDivElement>(null);
  // 플레이리스트를 바꾸면 선택 모드가 저절로 풀리도록 대상 id를 함께 들고 있어요
  const [selection, setSelection] = useState<{ playlistId: string; ids: Set<string>; anchor: number | null } | null>(null);
  const selecting = selection !== null && selection.playlistId === activePlaylist?.id;
  const selectedIds = selecting ? tracks.filter((t) => selection.ids.has(t.playlistTrackId)).map((t) => t.playlistTrackId) : [];
  const allSelected = selecting && tracks.length > 0 && selectedIds.length === tracks.length;

  const toggleSelecting = () => {
    if (selecting) setSelection(null);
    else if (activePlaylist) setSelection({ playlistId: activePlaylist.id, ids: new Set(), anchor: null });
  };

  const toggleTrack = (idx: number, range: boolean) => {
    if (!selecting) return;
    const ids = new Set(selection.ids);
    const id = tracks[idx]!.playlistTrackId;
    const select = !ids.has(id);
    const from = range && selection.anchor !== null ? selection.anchor : idx;
    for (const track of tracks.slice(Math.min(from, idx), Math.max(from, idx) + 1)) {
      if (select) ids.add(track.playlistTrackId);
      else ids.delete(track.playlistTrackId);
    }
    setSelection({ ...selection, ids, anchor: idx });
  };

  const toggleAll = () => {
    if (!selecting) return;
    setSelection({ ...selection, ids: new Set(allSelected ? [] : tracks.map((t) => t.playlistTrackId)), anchor: null });
  };

  const {
    touchDragIdx,
    dragOverIdx,
    setDragOverIdx,
    moveTrack,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
    handleKeyDown,
  } = usePlaylistTouchReorder({
    trackCount: tracks.length,
    draggedIdx,
    reordering,
    onDragStart,
    onDrop,
    onDragEnd,
    parentRef,
    headerRef,
    rowVirtualizer,
  });

  if (detailLoading) {
    return (
      <div role="status" aria-label="플레이리스트 정보를 불러오는 중" className="flex h-full flex-col gap-6">
        <Card padding="md" className="space-y-3">
          <SkeletonLine width="14rem" height="h-7" />
          <SkeletonLine width="10rem" height="h-4" />
        </Card>
        <Card padding="none" className="flex-1 divide-y divide-border-subtle p-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 py-3">
              <SkeletonLine width="2.5rem" height="h-10" className="shrink-0" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <SkeletonLine width="55%" height="h-4" />
                <SkeletonLine width="30%" height="h-3" />
              </div>
              <SkeletonLine width="3rem" height="h-4" className="shrink-0" />
            </div>
          ))}
        </Card>
      </div>
    );
  }

  if (detailError && !activePlaylist) {
    return (
      <ErrorPanel
        message="플레이리스트를 불러오지 못했어요"
        onRetry={onRetryDetail}
      />
    );
  }

  if (!activePlaylist) {
    return <EmptyState icon={Music} title="선택된 플레이리스트가 없어요." className="lg:min-h-[400px]" />;
  }

  return (
    <div className="flex h-full flex-col gap-6">
      <PlaylistDetailHeader
        playlist={activePlaylist}
        covers={playlistCovers(tracks.slice(0, PLAYLIST_COVER_SCAN).map((track) => track.thumbnail))}
        stats={stats}
        hasTracks={tracks.length > 0}
        selecting={selecting}
        formatTotalDuration={formatTotalDuration}
        onToggleSelecting={toggleSelecting}
        onOpenEdit={onOpenEdit}
        onOpenDelete={onOpenDelete}
        onOpenAddTrack={onOpenAddTrack}
      />

      <Card padding="none" className={`flex-1 overflow-hidden ${tracks.length === 0 ? "min-h-[320px]" : ""}`} style={tracks.length > 0 ? { maxHeight: "calc(100svh - 17rem)" } : undefined}>
        {tracks.length === 0 ? (
          <EmptyState
            className="flex-1 border-none bg-transparent"
            icon={Music}
            title="플레이리스트가 비어 있어요."
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={onOpenAddTrack}>
                곡 추가하기
              </Button>
            }
          />
        ) : (
          <div ref={parentRef} className="w-full flex-1 overflow-auto" onKeyDown={(e) => { if (e.key === "Escape" && selecting) setSelection(null); }}>
            {selecting && (
              <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border-subtle bg-card px-4 py-2">
                <label className="flex min-h-9 flex-1 cursor-pointer items-center gap-3 text-xs font-bold text-foreground pointer-coarse:min-h-11">
                  <input type="checkbox" className="peer sr-only" checked={allSelected} onChange={toggleAll} />
                  <CheckBoxIcon checked={allSelected} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
                  <span aria-live="polite">{selectedIds.length}곡 선택</span>
                </label>
                <Button variant="danger" size="sm" disabled={selectedIds.length === 0} onClick={() => onRemoveTracks(selectedIds)}>
                  <Trash2 size={14} />
                  지우기
                </Button>
              </div>
            )}
            <div ref={headerRef} className={`${selecting ? "hidden" : "hidden md:flex"} sticky top-0 z-10 items-center border-b border-border-subtle bg-card px-4 py-3 text-xs font-bold text-muted-foreground`}>
              <div className="w-10 shrink-0 text-center">#</div>
              <div className="min-w-0 flex-1">곡 정보</div>
              <div className="w-32 shrink-0 px-2">아티스트</div>
              <div className="w-24 shrink-0 text-right">시간</div>
              <div className="ml-4 w-12 shrink-0 text-center">동작</div>
            </div>

            <div
              role="list"
              aria-label="플레이리스트 곡 목록"
              className="relative w-full"
              style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const idx = virtualRow.index;
                const track = tracks[idx];
                const isDragging = draggedIdx === idx || touchDragIdx === idx;
                const isDragOver = dragOverIdx === idx && (draggedIdx !== null || touchDragIdx !== null) && draggedIdx !== idx && touchDragIdx !== idx;
                return (
                  <PlaylistTrackRow
                    key={track.playlistTrackId}
                    track={track}
                    idx={idx}
                    totalTracks={tracks.length}
                    height={virtualRow.size}
                    startY={virtualRow.start}
                    selecting={selecting}
                    selected={Boolean(selecting && selection.ids.has(track.playlistTrackId))}
                    isDragging={isDragging}
                    isDragOver={isDragOver}
                    reordering={reordering}
                    onToggleSelect={toggleTrack}
                    onMove={moveTrack}
                    onRemove={onRemoveTrack}
                    onDragStart={onDragStart}
                    onDragOver={(e) => {
                      setDragOverIdx(idx);
                      onDragOver(e);
                    }}
                    onDrop={(e, dropIdx) => {
                      onDrop(e, dropIdx);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      onDragEnd();
                      setDragOverIdx(null);
                    }}
                    onKeyDown={handleKeyDown(idx)}
                    onTouchStart={handleTouchStart(idx)}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    onTouchCancel={handleTouchCancel}
                  />
                );
              })}
            </div>

            {tracks.length > 0 && (
              <div className="flex select-none items-center justify-end px-4 py-3 text-xs text-muted-foreground">
                <Button variant="ghost" size="xs" onClick={onOpenAddTrack} className="font-bold text-primary-text hover:bg-primary/10 hover:text-primary-text">
                  <Plus size={13} />
                  곡 더 추가하기
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
