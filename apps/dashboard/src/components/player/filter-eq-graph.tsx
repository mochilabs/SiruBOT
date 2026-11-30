"use client";

import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import {
  clampEqDb,
  EQ_BAND_FREQUENCIES_HZ,
  EQ_DB_MAX,
  EQ_DB_MIN,
  EQ_DB_STEP,
} from "@sirubot/utils/audioFilters";

import { haptic,type HapticKind } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const BAND_COUNT = EQ_BAND_FREQUENCIES_HZ.length;
const DB_SPAN = EQ_DB_MAX - EQ_DB_MIN;
const GRID_STEP_DB = 6;
const GRID_DB = Array.from(
  { length: Math.floor(EQ_DB_MAX / GRID_STEP_DB) - Math.ceil(EQ_DB_MIN / GRID_STEP_DB) + 1 },
  (_, i) => (Math.floor(EQ_DB_MAX / GRID_STEP_DB) - i) * GRID_STEP_DB,
);
const PAGE_STEP_DB = 3;

function crossedDetent(before: number, after: number): boolean {
  return Math.floor(before / GRID_STEP_DB) !== Math.floor(after / GRID_STEP_DB);
}

/** Linear-motor style feel: a crisp tick per step, a firmer one on each gridline, a double pulse at the limits. */
export function feelFor(prev: readonly number[], next: readonly number[]): HapticKind | null {
  let kind: HapticKind | null = null;
  next.forEach((db, i) => {
    const before = prev[i]!;
    if (db === before) return;
    if ((db === EQ_DB_MAX || db === EQ_DB_MIN) && Math.abs(before) < Math.abs(db)) {
      kind = "limit";
    } else if (kind !== "limit") {
      kind = crossedDetent(before, db) ? "detent" : (kind ?? "tick");
    }
  });
  return kind;
}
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

function fullBands(bands: readonly number[]): number[] {
  return Array.from({ length: BAND_COUNT }, (_, i) => bands[i] ?? 0);
}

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

const ZERO_Y = (topPercent(0) / 100) * VIEW_H;

function CurveLayers({ bands, strokeWidth = 2.5 }: { bands: readonly number[]; strokeWidth?: number }) {
  const curve = curvePath(fullBands(bands));
  return (
    <>
      <path d={`${curve} L ${VIEW_W} ${ZERO_Y} L 0 ${ZERO_Y} Z`} className="fill-primary-control/15" />
      <path
        d={curve}
        fill="none"
        className="stroke-primary-control"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </>
  );
}

export function EqCurvePreview({ bands, className }: { bands: readonly number[]; className?: string }) {
  return (
    <svg aria-hidden className={className} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none">
      <line
        x1={0}
        x2={VIEW_W}
        y1={ZERO_Y}
        y2={ZERO_Y}
        className="stroke-foreground/20"
        vectorEffect="non-scaling-stroke"
      />
      <CurveLayers bands={bands} strokeWidth={2} />
    </svg>
  );
}

interface FilterEqGraphProps {
  bands: readonly number[];
  disabled?: boolean;
  /** Taller plot for the mobile sheet. */
  size?: "default" | "tall";
  onDragStart?: () => void;
  /** Every intermediate value while dragging; nothing should be sent from here. */
  onDraftChange: (bands: number[]) => void;
  /** The settled value after a drag, key press or double-click. */
  onCommit: (bands: number[]) => void;
}

interface DragState {
  bands: number[];
  /**
   * "grab": dragging one handle with a mouse, the value follows the pointer's movement.
   * "paint": every band the pointer passes over takes the pointer's height, like drawing the curve.
   */
  mode: { kind: "grab"; index: number; startY: number; startValue: number } | { kind: "paint"; lastIndex: number; lastDb: number };
  changed: boolean;
}

export function FilterEqGraph({
  bands,
  disabled = false,
  size = "default",
  onDragStart,
  onDraftChange,
  onCommit,
}: FilterEqGraphProps) {
  const plotRef = useRef<HTMLDivElement>(null);
  const handleRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragRef = useRef<DragState | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const values = fullBands(bands);
  // Key repeats can arrive before the parent re-renders with the last commit; build on what was committed, not on stale props.
  const latestRef = useRef(values);
  useLayoutEffect(() => {
    latestRef.current = values;
  });

  function pointerPosition(event: PointerEvent<HTMLDivElement>) {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const index = Math.min(
      BAND_COUNT - 1,
      Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * BAND_COUNT)),
    );
    const db = clampEqDb(EQ_DB_MAX - ((event.clientY - rect.top) / rect.height) * DB_SPAN);
    return { rect, index, db };
  }

  function applyPointer(drag: DragState, event: PointerEvent<HTMLDivElement>) {
    const pos = pointerPosition(event);
    if (!pos) return;
    const next = [...drag.bands];

    if (drag.mode.kind === "grab") {
      const { index, startY, startValue } = drag.mode;
      next[index] = clampEqDb(startValue - ((event.clientY - startY) / pos.rect.height) * DB_SPAN);
      setActiveIndex(index);
    } else {
      // Fill every band between the previous and current pointer column, so a fast swipe leaves no gaps.
      const { lastIndex, lastDb } = drag.mode;
      const span = pos.index - lastIndex;
      const steps = Math.abs(span);
      for (let s = 0; s <= steps; s++) {
        const index = lastIndex + Math.sign(span) * s;
        next[index] = steps === 0 ? pos.db : clampEqDb(lastDb + ((pos.db - lastDb) * s) / steps);
      }
      drag.mode = { kind: "paint", lastIndex: pos.index, lastDb: pos.db };
      setActiveIndex(pos.index);
    }

    const feel = feelFor(drag.bands, next);
    if (!feel) return;
    haptic(feel);
    drag.bands = next;
    drag.changed = true;
    onDraftChange(next);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0) return;
    const pos = pointerPosition(event);
    if (!pos) return;
    const handle = (event.target as HTMLElement).closest<HTMLElement>("[data-band-index]");
    const grabIndex = handle && event.pointerType !== "touch" ? Number(handle.dataset.bandIndex) : null;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    handleRefs.current[grabIndex ?? pos.index]?.focus({ preventScroll: true });
    onDragStart?.();

    const drag: DragState = {
      bands: values,
      mode:
        grabIndex !== null
          ? { kind: "grab", index: grabIndex, startY: event.clientY, startValue: values[grabIndex]! }
          : { kind: "paint", lastIndex: pos.index, lastDb: pos.db },
      changed: false,
    };
    dragRef.current = drag;
    applyPointer(drag, event);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag) applyPointer(drag, event);
  }

  function endDrag() {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setActiveIndex(null);
    if (drag.changed) onCommit(drag.bands);
  }

  function commitBand(index: number, db: number) {
    const base = latestRef.current;
    const next = [...base];
    next[index] = clampEqDb(db);
    if (next[index] === base[index]) return;
    latestRef.current = next;
    onCommit(next);
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const current = latestRef.current[index]!;
    const target: Record<string, number> = {
      ArrowUp: current + EQ_DB_STEP,
      ArrowRight: current + EQ_DB_STEP,
      ArrowDown: current - EQ_DB_STEP,
      ArrowLeft: current - EQ_DB_STEP,
      PageUp: current + PAGE_STEP_DB,
      PageDown: current - PAGE_STEP_DB,
      Home: EQ_DB_MIN,
      End: EQ_DB_MAX,
      "0": 0,
    };
    if (!(event.key in target)) return;
    event.preventDefault();
    commitBand(index, target[event.key]!);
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
            "relative min-w-0 flex-1 touch-none select-none rounded-control bg-surface-1 py-3 shadow-control-boundary",
            size === "tall" ? "h-64" : "h-44 sm:h-52",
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
              <CurveLayers bands={values} />
            </svg>

            {EQ_BAND_FREQUENCIES_HZ.map((hz, index) => {
              const value = values[index]!;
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
                    if (!disabled) commitBand(index, 0);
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
            const value = values[index]!;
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
