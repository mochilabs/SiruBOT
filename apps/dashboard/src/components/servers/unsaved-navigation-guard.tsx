"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { withPending } from "@/lib/with-pending";

import { saveBeforeLeaving } from "./save-before-leaving";
import { subscribeDirtySaveBars } from "./settings-dirty-store";
import { hasUnsavedSettings } from "./settings-shared";

let guardedNavigateHandler: ((href: string) => boolean) | null = null;
let lastObservedLocation = "";

function currentRelativeUrl(loc: Location): string {
  return `${loc.pathname}${loc.search}${loc.hash}`;
}

export function syncGuardLocation(href?: string): void {
  if (typeof window === "undefined") return;
  lastObservedLocation = href ?? currentRelativeUrl(window.location);
}

/** Routes programmatic navigations (e.g. Command Palette) through the active unsaved-changes guard. */
export function requestGuardedNavigate(href: string, fallbackNavigate?: (href: string) => void): void {
  if (hasUnsavedSettings() && guardedNavigateHandler?.(href)) {
    return;
  }
  fallbackNavigate?.(href);
}

/** App Router에는 라우트 변경 이벤트가 없어 `next/link`의 `<a>` 클릭을 캡처 단계에서 잡는다. */
export function internalNavigationTarget(event: MouseEvent, current: Location): string | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = event.target instanceof Element ? event.target.closest("a") : null;
  if (!anchor || !anchor.href) return null;
  if (anchor.hasAttribute("download")) return null;
  if (anchor.target && anchor.target !== "_self") return null;
  const url = new URL(anchor.href, current.href);
  if (url.origin !== current.origin) return null;
  if (url.pathname === current.pathname && url.search === current.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function UnsavedNavigationGuard() {
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const wasDirtyRef = useRef(false);

  useEffect(() => {
    lastObservedLocation = currentRelativeUrl(window.location);
    wasDirtyRef.current = hasUnsavedSettings();

    const unsubscribeDirty = subscribeDirtySaveBars(() => {
      const dirty = hasUnsavedSettings();
      if (dirty && !wasDirtyRef.current) {
        lastObservedLocation = currentRelativeUrl(window.location);
      }
      wasDirtyRef.current = dirty;
    });

    const handleGuardedNavigate = (href: string): boolean => {
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) return false;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return false;
      setPendingHref(`${url.pathname}${url.search}${url.hash}`);
      return true;
    };
    guardedNavigateHandler = handleGuardedNavigate;

    const handleClick = (event: MouseEvent) => {
      if (!hasUnsavedSettings()) return;
      const href = internalNavigationTarget(event, window.location);
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingHref(href);
    };

    const handlePopState = (event: PopStateEvent) => {
      const next = currentRelativeUrl(window.location);
      if (!hasUnsavedSettings()) {
        lastObservedLocation = next;
        return;
      }
      const origin = lastObservedLocation;
      if (!origin || next === origin) return;
      const nextUrl = new URL(next, window.location.href);
      const originUrl = new URL(origin, window.location.href);
      if (nextUrl.pathname === originUrl.pathname && nextUrl.search === originUrl.search) {
        lastObservedLocation = next;
        return;
      }
      event.stopImmediatePropagation();
      window.history.pushState(null, "", origin);
      setPendingHref(next);
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handlePopState, true);
    return () => {
      unsubscribeDirty();
      if (guardedNavigateHandler === handleGuardedNavigate) guardedNavigateHandler = null;
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handlePopState, true);
    };
  }, []);

  const leave = () => {
    const href = pendingHref;
    setPendingHref(null);
    if (href) {
      lastObservedLocation = href;
      router.push(href);
    }
  };
  const saveAndLeave = async () => {
    if (saving) return;
    await withPending(setSaving, async () => {
      if (await saveBeforeLeaving("all")) leave();
      else setPendingHref(null);
    });
  };

  return (
    <Dialog open={pendingHref !== null} onOpenChange={(open) => { if (!open && !saving) setPendingHref(null); }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>저장하지 않은 변경 사항</DialogTitle>
          <DialogDescription>이동하면 저장하지 않은 변경 사항이 사라져요.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" disabled={saving} onClick={() => setPendingHref(null)}>
            계속 편집
          </Button>
          <Button variant="secondary" className="min-h-11" disabled={saving} onClick={leave}>
            저장하지 않고 이동
          </Button>
          <Button variant="cta" className="min-h-11" loading={saving} onClick={() => void saveAndLeave()}>
            저장하고 이동
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
