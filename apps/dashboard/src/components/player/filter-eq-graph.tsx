"use client";

import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import {
  clampEqDb,
  EQ_BAND_FREQUENCIES_HZ,
  EQ_DB_MAX,
  EQ_DB_MIN,
  EQ_DB_STEP,
} from "@sirubot/utils/audioFilters";

import { cn } from "@/lib/utils";

const BAND_COUNT = EQ_BAND_FREQUENCIES_HZ.length;
const DB_SPAN = EQ_DB_MAX - EQ_DB_MIN;
const GRID_DB = [6, 0, -6, -12].filter((db) => db >= EQ_DB_MIN && db <= EQ_DB_MAX);
const PAGE_STEP_DB = 3;
const VIEW_W = 1000;
const VIEW_H = 300;

export function formatBandHz(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k Hz` : `${hz} Hz`;
}

export function formatEqDb(db: number): string {
  if (db === 0) return "0 dB";
  return db > 0 ? `+${db.toFixed(1)} dB` : `${db.toFixed(1)} dB`;
}

function shortHz(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}

function shortDb(db: number): string {
  if (db === 0) return "0";
  const text = Number.isInteger(db) ? String(db) : db.toFixed(1);
  return db > 0 ? `+${text}` : text;
}

const topPercent = (db: number) => ((EQ_DB_MAX - db) / DB_SPAN) * 100;
const bandXPercent = (index: number) => ((index + 0.5) / BAND_COUNT) * 100;

/** Catmull-Rom through the band points, flat out to both edges, as a cubic Bézier path. */
function curvePath(bands: readonly number[]): string {
  const clampY = (y: number) => Math.min(VIEW_H, Math.max(0, y));
  const points = bands.map((db, i) => ({
    x: (bandXPercent(i) / 100) * VIEW_W,
    y: (topPercent(db) / 100) * VIEW_H,
  }));
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let d = `M 0 ${first.y} L ${first.x} ${first.y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
  }
  return `${d} L ${VIEW_W} ${last.y}`;
}

interface FilterEqGraphProps {
  bands: readonly number[];
  disabled?: boolean;
  onDragStart?: () => void;
  onBandChange: (index: number, value: number) => void;
  onBandCommit: (index: number, value: number) => void;
}

interface DragState {
  index: number;
  value: number;
  /** Set when the drag started on a handle: the value then follows the pointer's movement instead of jumping to it. */
  grab: { startY: number; startValue: number } | null;
}

export function FilterEqGraph({
  bands,
  disabled = false,
  onDragStart,
  onBandChange,
  onBandCommit,
}: FilterEqGraphProps) {
  const plotRef = useRef<HTMLDivElement>(null);
  const handleRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragRef = useRef<DragState | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const valueAt = (index: number) => bands[index] ?? 0;
  const curve = curvePath(Array.from({ length: BAND_COUNT }, (_, i) => valueAt(i)));
  const zeroY = (topPercent(0) / 100) * VIEW_H;

  function dbFromPointer(clientY: number, drag: DragState): number {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || rect.height === 0) return drag.value;
    if (drag.grab) {
      return clampEqDb(drag.grab.startValue - ((clientY - drag.grab.startY) / rect.height) * DB_SPAN);
    }
    return clampEqDb(EQ_DB_MAX - ((clientY - rect.top) / rect.height) * DB_SPAN);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0) return;
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const handle = (event.target as HTMLElement).closest<HTMLElement>("[data-band-index]");
    const index = handle
      ? Number(handle.dataset.bandIndex)
      : Math.min(BAND_COUNT - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * BAND_COUNT)));

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    handleRefs.current[index]?.focus({ preventScroll: true });
    onDragStart?.();

    const drag: DragState = {
      index,
      value: valueAt(index),
      grab: handle ? { startY: event.clientY, startValue: valueAt(index) } : null,
    };
    dragRef.current = drag;
    setActiveIndex(index);
    const next = dbFromPointer(event.clientY, drag);
    if (next !== drag.value) {
      drag.value = next;
      onBandChange(index, next);
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const next = dbFromPointer(event.clientY, drag);
    if (next === drag.value) return;
    drag.value = next;
    onBandChange(drag.index, next);
  }

  function endDrag() {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setActiveIndex(null);
    onBandCommit(drag.index, drag.value);
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const current = valueAt(index);
    let next: number;
    switch (event.key) {
      case "ArrowUp":
      case "ArrowRight":
        next = current + EQ_DB_STEP;
        break;
      case "ArrowDown":
      case "ArrowLeft":
        next = current - EQ_DB_STEP;
        break;
      case "PageUp":
        next = current + PAGE_STEP_DB;
        break;
      case "PageDown":
        next = current - PAGE_STEP_DB;
        break;
      case "Home":
        next = EQ_DB_MIN;
        break;
      case "End":
        next = EQ_DB_MAX;
        break;
      case "0":
        next = 0;
        break;
      default:
        return;
    }
    event.preventDefault();
    next = clampEqDb(next);
    if (next !== current) onBandCommit(index, next);
  }

  return (
    <div className={cn("flex flex-col gap-2", disabled && "opacity-60")}>
      <div className="flex gap-2">
        <div aria-hidden className="relative w-7 shrink-0 py-3">
          <div className="relative h-full">
            {GRID_DB.map((db) => (
              <span
                key={db}
                className={cn(
                  "absolute right-0 -translate-y-1/2 text-2xs tabular-nums",
                  db === 0 ? "font-semibold text-foreground/70" : "text-muted-foreground",
                )}
                style={{ top: `${topPercent(db)}%` }}
              >
                {db > 0 ? `+${db}` : db}
              </span>
            ))}
          </div>
        </div>

        <div
          className={cn(
            "relative h-44 min-w-0 flex-1 touch-none select-none rounded-control bg-surface-1 py-3 shadow-control-boundary sm:h-52",
            disabled ? "cursor-not-allowed" : "cursor-crosshair",
          )}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          <div ref={plotRef} className="relative h-full">
            <svg
              aria-hidden
              className="absolute inset-0 h-full w-full overflow-visible"
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              preserveAspectRatio="none"
            >
              {EQ_BAND_FREQUENCIES_HZ.map((hz, i) => {
                const x = (bandXPercent(i) / 100) * VIEW_W;
                return (
                  <line
                    key={hz}
                    x1={x}
                    x2={x}
                    y1={0}
                    y2={VIEW_H}
                    className="stroke-foreground/5"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              {GRID_DB.map((db) => {
                const y = (topPercent(db) / 100) * VIEW_H;
                return (
                  <line
                    key={db}
                    x1={0}
                    x2={VIEW_W}
                    y1={y}
                    y2={y}
                    className={db === 0 ? "stroke-foreground/25" : "stroke-foreground/10"}
                    strokeDasharray={db === 0 ? undefined : "4 4"}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              <path
                d={`${curve} L ${VIEW_W} ${zeroY} L 0 ${zeroY} Z`}
                className="fill-primary-control/15"
              />
              <path
                d={curve}
                fill="none"
                className="stroke-primary-control"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {EQ_BAND_FREQUENCIES_HZ.map((hz, index) => {
              const value = valueAt(index);
              const active = activeIndex === index;
              return (
                <div
                  key={hz}
                  ref={(el) => {
                    handleRefs.current[index] = el;
                  }}
                  role="slider"
                  tabIndex={disabled ? -1 : 0}
                  aria-label={formatBandHz(hz)}
                  aria-orientation="vertical"
                  aria-valuemin={EQ_DB_MIN}
                  aria-valuemax={EQ_DB_MAX}
                  aria-valuenow={value}
                  aria-valuetext={formatEqDb(value)}
                  aria-disabled={disabled || undefined}
                  data-band-index={index}
                  onKeyDown={(event) => handleKeyDown(index, event)}
                  onDoubleClick={() => {
                    if (!disabled && value !== 0) onBandCommit(index, 0);
                  }}
                  className="group absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none"
                  style={{ left: `${bandXPercent(index)}%`, top: `${topPercent(value)}%` }}
                >
                  <span
                    className={cn(
                      "block size-3.5 rounded-full border-2 border-primary-control bg-background shadow-sm transition-transform duration-fast ease-standard motion-reduce:transition-none",
                      "group-hover:scale-125 group-focus-visible:scale-125 group-focus-visible:ring-4 group-focus-visible:ring-primary-control/30",
                      value !== 0 && "bg-primary-control",
                      active && "scale-125 ring-4 ring-primary-control/30",
                    )}
                  />
                  <span
                    className={cn(
                      "pointer-events-none absolute bottom-full mb-0.5 whitespace-nowrap rounded-control bg-foreground px-1.5 py-0.5 text-2xs font-bold tabular-nums text-background opacity-0 shadow-md transition-opacity duration-fast",
                      "group-hover:opacity-100 group-focus-visible:opacity-100",
                      active && "opacity-100",
                    )}
                  >
                    {formatEqDb(value)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div aria-hidden className="flex gap-2">
        <div className="w-7 shrink-0" />
        <div
          className="grid min-w-0 flex-1 text-center"
          style={{ gridTemplateColumns: `repeat(${BAND_COUNT}, minmax(0, 1fr))` }}
        >
          {EQ_BAND_FREQUENCIES_HZ.map((hz, index) => {
            const value = valueAt(index);
            return (
              <div key={hz} className="flex min-w-0 flex-col items-center gap-0.5">
                <span className="text-2xs font-medium text-muted-foreground">{shortHz(hz)}</span>
                <span
                  className={cn(
                    "text-2xs font-bold tabular-nums",
                    value === 0 ? "text-muted-foreground/60" : "text-primary-text",
                  )}
                >
                  {shortDb(value)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
