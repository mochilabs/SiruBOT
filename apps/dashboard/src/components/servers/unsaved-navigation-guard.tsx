"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { withPending } from "@/lib/with-pending";

import { saveBeforeLeaving } from "./save-before-leaving";
import { getRegisteredDiscardHandler, subscribeDirtySaveBars } from "./settings-dirty-store";
import { hasUnsavedSettings } from "./settings-shared";

let guardedNavigateHandler: ((href: string) => boolean) | null = null;
let lastObservedLocation = "";
let lastObservedHistoryState: unknown = null;
let openGuardDialog: ((href: string) => void) | null = null;
let popstateBound = false;

interface NavigationGuardEvent {
  navigationType: string;
  destination: { url: string };
  preventDefault(): void;
}

interface NavigationGuard {
  addEventListener(type: "navigate", listener: (event: NavigationGuardEvent) => void): void;
  removeEventListener(type: "navigate", listener: (event: NavigationGuardEvent) => void): void;
}

function currentRelativeUrl(loc: Location): string {
  return `${loc.pathname}${loc.search}${loc.hash}`;
}

function relativeFromUrl(url: string): string {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function guardTraversalTarget(next: string, origin: string): string | null {
  if (!origin || next === origin) return null;
  const nextUrl = new URL(next, window.location.href);
  const originUrl = new URL(origin, window.location.href);
  if (nextUrl.pathname === originUrl.pathname && nextUrl.search === originUrl.search) return null;
  return `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
}

export function syncGuardLocation(href?: string): void {
  if (typeof window === "undefined") return;
  const current = currentRelativeUrl(window.location);
  if (!href || href === current) lastObservedHistoryState = window.history.state;
  lastObservedLocation = href ?? current;
}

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

function observePopState(event: PopStateEvent): void {
  const next = currentRelativeUrl(window.location);
  if (!hasUnsavedSettings()) {
    lastObservedLocation = next;
    return;
  }
  if (!openGuardDialog) return;
  const target = guardTraversalTarget(next, lastObservedLocation);
  if (!target) {
    lastObservedLocation = next;
    return;
  }
  event.stopImmediatePropagation();
  window.history.pushState(lastObservedHistoryState ?? null, "", lastObservedLocation);
  openGuardDialog(target);
}

// Next 라우터는 루트 useEffect에서 popstate 리스너를 등록하므로, 이 차단 리스너를 모듈 평가 시점에
// 먼저 등록해야 가드가 클라이언트 내비게이션으로 나중에 붙어도 Next보다 먼저 듣는다.
if (typeof window !== "undefined" && !popstateBound) {
  popstateBound = true;
  window.addEventListener("popstate", observePopState, true);
}

export function UnsavedNavigationGuard({ onDiscardDrafts }: { onDiscardDrafts?: () => void } = {}) {
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const wasDirtyRef = useRef(false);

  useEffect(() => {
    lastObservedLocation = currentRelativeUrl(window.location);
    lastObservedHistoryState = window.history.state;
    wasDirtyRef.current = hasUnsavedSettings();

    const unsubscribeDirty = subscribeDirtySaveBars(() => {
      const dirty = hasUnsavedSettings();
      if (dirty && !wasDirtyRef.current) {
        lastObservedLocation = currentRelativeUrl(window.location);
        lastObservedHistoryState = window.history.state;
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
    openGuardDialog = setPendingHref;

    const handleClick = (event: MouseEvent) => {
      if (!hasUnsavedSettings()) return;
      const href = internalNavigationTarget(event, window.location);
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingHref(href);
    };

    const navigationGuard = (window as unknown as { navigation?: NavigationGuard }).navigation;
    const handleNavigate = (event: NavigationGuardEvent) => {
      if (event.navigationType !== "traverse" || !openGuardDialog || !hasUnsavedSettings()) return;
      const target = guardTraversalTarget(relativeFromUrl(event.destination.url), lastObservedLocation);
      if (!target) return;
      event.preventDefault();
      openGuardDialog(target);
    };
    navigationGuard?.addEventListener("navigate", handleNavigate);

    document.addEventListener("click", handleClick, true);
    return () => {
      unsubscribeDirty();
      openGuardDialog = null;
      if (guardedNavigateHandler === handleGuardedNavigate) guardedNavigateHandler = null;
      navigationGuard?.removeEventListener("navigate", handleNavigate);
      document.removeEventListener("click", handleClick, true);
    };
  }, []);

  const navigateAway = (href: string) => {
    lastObservedLocation = href;
    router.push(href);
  };
  const leave = () => {
    const href = pendingHref;
    setPendingHref(null);
    if (!href) return;
    const target = new URL(href, window.location.href);
    if (target.pathname === window.location.pathname) {
      getRegisteredDiscardHandler()?.();
      onDiscardDrafts?.();
    }
    navigateAway(href);
  };
  const saveAndLeave = async () => {
    if (saving) return;
    await withPending(setSaving, async () => {
      if (await saveBeforeLeaving("all")) {
        const href = pendingHref;
        setPendingHref(null);
        if (href) navigateAway(href);
      } else {
        setPendingHref(null);
      }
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
