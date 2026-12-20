"use client";

import { useLayoutEffect } from "react";

let shellUsers = 0;
let shellOn = false;
let shellStartedAt = 0;

// Skeleton → loading → page each remount the route fade wrappers; resuming their fade from when the shell
// appeared makes the swaps read as one fade instead of the sidebar blinking back to transparent.
function resumeRouteFades(elapsed: number) {
  for (const el of document.querySelectorAll<HTMLElement>("[data-route-fade]")) {
    for (const animation of el.getAnimations()) animation.currentTime = elapsed;
  }
}

/**
 * Keeps the route fade continuous while app-shell pages hand over to each other. The shell look itself
 * (navbar in the sidebar's colour) is pure CSS keyed on `[data-shell-sidebar]` in globals.css, so it is
 * already right in the server-rendered first paint.
 */
export function useAppShell(enabled = true) {
  useLayoutEffect(() => {
    if (!enabled) return;
    shellUsers += 1;
    if (!shellOn) {
      shellOn = true;
      shellStartedAt = performance.now();
    } else {
      resumeRouteFades(performance.now() - shellStartedAt);
    }
    return () => {
      shellUsers -= 1;
      // Deferred so an unmount followed by a mount in the same commit (skeleton → page) counts as staying on.
      setTimeout(() => {
        if (shellUsers === 0) shellOn = false;
      }, 0);
    };
  }, [enabled]);
}

/** Turns the app shell on from a server component such as a route's loading skeleton. */
export function AppShellMarker() {
  useAppShell();
  return null;
}

/**
 * Rounds the inner corner where the navbar meets the sidebar. Sits at the top of the content column and
 * stays under the navbar while the page scrolls; the outward shadow paints the chrome colour outside the curve.
 */
export function ShellCorner() {
  return (
    <div aria-hidden className="pointer-events-none sticky top-(--navbar-h) z-(--z-overlay) hidden h-0 expanded:block">
      <div className="absolute -left-px -top-px size-(--radius-card) overflow-hidden">
        <div className="size-[calc(var(--radius-card)*2)] rounded-tl-card border-l border-t border-border-subtle shadow-[0_0_0_var(--radius-card)_var(--surface-1)]" />
      </div>
    </div>
  );
}
