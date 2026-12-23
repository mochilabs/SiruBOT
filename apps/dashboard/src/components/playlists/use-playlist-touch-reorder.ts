"use client";

import { useEffect, useRef, useState } from "react";
import { type Virtualizer } from "@tanstack/react-virtual";

const dragEventShim = {
  preventDefault() {},
  dataTransfer: { effectAllowed: "move" },
} as unknown as React.DragEvent;

interface UsePlaylistTouchReorderOptions {
  trackCount: number;
  draggedIdx: number | null;
  reordering: boolean;
  onDragStart: (e: React.DragEvent, idx: number) => void;
  onDrop: (e: React.DragEvent, idx: number) => void;
  onDragEnd: () => void;
  parentRef: React.RefObject<HTMLDivElement | null>;
  headerRef: React.RefObject<HTMLDivElement | null>;
  rowVirtualizer: Virtualizer<HTMLDivElement, Element>;
}

export function usePlaylistTouchReorder({
  trackCount,
  draggedIdx,
  reordering,
  onDragStart,
  onDrop,
  onDragEnd,
  parentRef,
  headerRef,
  rowVirtualizer,
}: UsePlaylistTouchReorderOptions) {
  const [pendingMove, setPendingMove] = useState<{ from: number; to: number } | null>(null);
  const [touchDragIdx, setTouchDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{ clientY: number; clientX: number } | null>(null);
  const touchActiveRef = useRef(false);

  const clearTouchTimer = () => {
    if (touchTimerRef.current) {
      clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
  };

  const cancelLongPress = () => {
    clearTouchTimer();
    touchStartRef.current = null;
  };

  const clearTouchDrag = () => {
    cancelLongPress();
    touchActiveRef.current = false;
    setTouchDragIdx(null);
    setDragOverIdx(null);
  };

  useEffect(() => {
    if (!pendingMove || draggedIdx !== pendingMove.from) return;
    onDrop(dragEventShim, pendingMove.to);
    onDragEnd();
    setPendingMove(null);
  }, [pendingMove, draggedIdx, onDrop, onDragEnd]);

  useEffect(() => () => clearTouchTimer(), []);

  // React의 touchmove는 passive라 preventDefault가 무시돼요 — 드래그 중에만 non-passive 네이티브 리스너로 스크롤을 막아요.
  const hasTracks = trackCount > 0;
  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    const block = (e: TouchEvent) => {
      if (touchActiveRef.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, [parentRef, hasTracks]);

  const moveTrack = (from: number, to: number) => {
    if (reordering) return;
    if (to < 0 || to >= trackCount || from === to) return;
    onDragStart(dragEventShim, from);
    setPendingMove({ from, to });
  };

  const reorderingRef = useRef(reordering);
  useEffect(() => {
    reorderingRef.current = reordering;
  });

  const beginTouchDrag = (idx: number) => {
    if (reorderingRef.current) return;
    touchActiveRef.current = true;
    setTouchDragIdx(idx);
    setDragOverIdx(idx);
    onDragStart(dragEventShim, idx);
  };

  const handleTouchStart = (idx: number) => (e: React.TouchEvent) => {
    if (reordering || e.touches.length !== 1) return;
    if ((e.target as Element).closest("a, button, input, label")) return;
    const touch = e.touches[0]!;
    touchStartRef.current = { clientY: touch.clientY, clientX: touch.clientX };
    clearTouchTimer();
    touchTimerRef.current = setTimeout(() => {
      if (!touchStartRef.current) return;
      beginTouchDrag(idx);
    }, 220);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    if (!touchActiveRef.current) {
      if (touchStartRef.current) {
        const dy = Math.abs(touch.clientY - touchStartRef.current.clientY);
        const dx = Math.abs(touch.clientX - touchStartRef.current.clientX);
        if (dy > 8 || dx > 8) clearTouchTimer();
      }
      return;
    }
    const parent = parentRef.current;
    if (!parent || touchDragIdx === null) return;
    const rect = parent.getBoundingClientRect();
    const headerHeight = headerRef.current?.offsetHeight ?? 0;
    const offset = touch.clientY - rect.top + parent.scrollTop - headerHeight;
    const item = rowVirtualizer.getVirtualItemForOffset(offset);
    const clamped = item
      ? Math.max(0, Math.min(trackCount - 1, item.index))
      : Math.max(0, Math.min(trackCount - 1, Math.floor(offset / 56)));
    setDragOverIdx(clamped);
  };

  const handleTouchEnd = () => {
    if (!touchActiveRef.current) {
      cancelLongPress();
      return;
    }
    if (touchDragIdx !== null && dragOverIdx !== null && touchDragIdx !== dragOverIdx) {
      moveTrack(touchDragIdx, dragOverIdx);
    } else {
      onDragEnd();
    }
    clearTouchDrag();
  };

  const handleTouchCancel = () => {
    if (!touchActiveRef.current) {
      cancelLongPress();
      return;
    }
    onDragEnd();
    clearTouchDrag();
  };

  const handleKeyDown = (idx: number) => (e: React.KeyboardEvent) => {
    if (!e.altKey) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      moveTrack(idx, idx - 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      moveTrack(idx, idx + 1);
    }
  };

  return {
    touchDragIdx,
    dragOverIdx,
    setDragOverIdx,
    moveTrack,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
    handleKeyDown,
  };
}
