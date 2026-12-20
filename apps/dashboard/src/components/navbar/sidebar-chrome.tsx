"use client";

import { useEffect } from "react";

/**
 * While mounted, wide screens run the page as an app shell: the site navbar keeps its width but takes the
 * sidebar's colour and the page's sidebar sits under it (see `html[data-app-shell]` in globals.css).
 * Narrow screens keep the navbar and dock as they are.
 */
const SHELL_ENTER_MS = 500;
let shellUsers = 0;
let enterTimer: ReturnType<typeof setTimeout> | undefined;

export function useAppShell(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    shellUsers += 1;
    if (root.dataset.appShell === undefined) {
      // "enter" plays the navbar/sidebar entrance once; the skeleton handing over to the page keeps the shell on.
      root.dataset.appShell = "enter";
      clearTimeout(enterTimer);
      enterTimer = setTimeout(() => {
        if (root.dataset.appShell === "enter") root.dataset.appShell = "";
      }, SHELL_ENTER_MS);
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
