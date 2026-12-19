"use client";

import { useEffect } from "react";

/**
 * While mounted, wide screens run the page as an app shell: the site navbar spans the full width in the
 * sidebar's colour and the page's sidebar sits under it (see `html[data-app-shell]` in globals.css).
 * Narrow screens keep the navbar and dock as they are.
 */
export function useAppShell(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    root.dataset.appShell = "";
    return () => {
      delete root.dataset.appShell;
    };
  }, [enabled]);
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
