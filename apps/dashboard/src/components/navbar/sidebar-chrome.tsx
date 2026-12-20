"use client";

import { useLayoutEffect } from "react";

let shellUsers = 0;
let shellStartedAt = 0;

// Skeleton → loading → page each remount the route fade wrappers; resuming their fade from when the shell
// turned on makes the swaps read as one fade instead of the sidebar blinking back to transparent.
function resumeRouteFades(elapsed: number) {
  for (const el of document.querySelectorAll<HTMLElement>("[data-route-fade]")) {
    for (const animation of el.getAnimations()) animation.currentTime = elapsed;
  }
}

/**
 * While mounted, wide screens run the page as an app shell: the site navbar keeps its width but takes the
 * sidebar's colour and the page's sidebar sits under it (see `html[data-app-shell]` in globals.css).
 * Narrow screens keep the navbar and dock as they are.
 */
export function useAppShell(enabled = true) {
  // Layout effect: the navbar starts changing colour in the same frame the page starts fading in.
  useLayoutEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    shellUsers += 1;
    if (root.dataset.appShell === undefined) {
      root.dataset.appShell = "";
      shellStartedAt = performance.now();
    } else {
      resumeRouteFades(performance.now() - shellStartedAt);
    }
    return () => {
      shellUsers -= 1;
      // Deferred so an unmount followed by a mount in the same commit (skeleton → page) doesn't flash the plain navbar.
      setTimeout(() => {
        if (shellUsers === 0) delete root.dataset.appShell;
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
