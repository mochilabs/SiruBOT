"use client";

import { useLayoutEffect, useRef } from "react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";

export function isPositionAdvancing(state: LivePlayerState): boolean {
  return !state.isStream && state.durationMs > 0 && !state.stale && state.playing && !state.paused;
}

// `now` is a parameter so render-time callers stay pure (React Compiler memoizes plain calls).
export function interpolatedPositionMs(state: LivePlayerState, receivedAt: number, now: number): number {
  if (!isPositionAdvancing(state)) return state.positionMs;
  const elapsed = Math.max(0, now - receivedAt);
  return Math.min(state.durationMs, state.positionMs + elapsed);
}

function positionRatio(state: LivePlayerState, receivedAt: number, now: number): number {
  if (state.durationMs <= 0) return 0;
  const positionMs = interpolatedPositionMs(state, receivedAt, now);
  return Math.min(1, Math.max(0, positionMs / state.durationMs));
}

export function ProgressBar({
  state,
  receivedAt,
  now,
}: {
  state: LivePlayerState;
  receivedAt: number;
  now: number;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const isIndeterminate = state.isStream || state.durationMs <= 0;
  const advancing = isPositionAdvancing(state);
  const ratio = positionRatio(state, receivedAt, now);

  // rAF owns the width while playing; the `now` ticks only refresh aria-valuenow.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (isIndeterminate || !bar) return;
    const draw = () => {
      bar.style.width = `${positionRatio(state, receivedAt, Date.now()) * 100}%`;
    };
    draw();
    if (!advancing) return;
    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [isIndeterminate, advancing, state, receivedAt]);

  if (isIndeterminate) {
    return <div className="h-2 w-full rounded-full bg-surface-1" />;
  }

  return (
    <div
      role="progressbar"
      aria-label="재생 진행률"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      className="h-2 w-full overflow-hidden rounded-full bg-surface-1"
    >
      <div ref={barRef} className="h-full rounded-full bg-primary-control" />
    </div>
  );
}
