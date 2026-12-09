"use client";

import type { HTMLAttributes, ReactNode } from "react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, LogIn, Menu, X } from "lucide-react";

import { DOCK_SAVE_SLOT_ID } from "@/components/navbar/links";
import { Portal } from "@/components/overlay/portal";
import { InfoBox, WarningBox } from "@/components/primitives/notice-box";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { ApiError } from "@/lib/api-error";
import { cn } from "@/lib/utils";
import { withPending } from "@/lib/with-pending";


export function PanelHeader({
  title,
  description,
  action,
  page = false,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  page?: boolean;
}) {
  const navIcon = useContext(PanelNavIcon);
  const openMenu = useContext(OpenFeatureMenu);
  const titleSize = page ? "text-3xl sm:text-4xl" : "text-xl sm:text-2xl";
  return (
    <header data-slot="panel-header" className="flex min-w-0 flex-col gap-1 break-words">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {openMenu && (
          <button
            type="button"
            aria-label={`기능 메뉴 열기, 현재 ${title}`}
            onClick={openMenu}
            className={cn("-mx-2.5 -my-1.5 flex min-h-11 min-w-0 items-center gap-2.5 rounded-control px-2.5 text-left font-bold tracking-[-0.02em] text-foreground transition-control duration-fast hover:bg-surface-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring lg:hidden", titleSize)}
          >
            <Menu size={page ? 24 : 18} aria-hidden className="shrink-0 text-muted-foreground" />
            <span className="truncate">{title}</span>
          </button>
        )}
        <h2 className={cn("flex min-w-0 items-center gap-2.5 font-bold tracking-[-0.02em] text-foreground", titleSize, openMenu && "max-lg:sr-only")}>
          {navIcon && (
            <span aria-hidden className={cn("flex shrink-0 items-center justify-center text-primary-text", page ? "size-8 [&_svg]:size-7" : "size-6 [&_svg]:size-5")}>
              {navIcon}
            </span>
          )}
          {title}
        </h2>
        {action && <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center gap-2">{action}</div>}
      </div>
      {description && <p className={cn("font-medium text-muted-foreground/90", page ? "text-sm sm:text-base" : "text-sm")}>{description}</p>}
    </header>
  );
}

export { InfoBox, WarningBox };

export function RetryLink({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onRetry}
      className={cn(buttonVariants({ variant: "link" }), "font-semibold", className)}
    >
      다시 시도
    </button>
  );
}

export function ChannelListError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <WarningBox>
      채널 목록을 불러오지 못했어요. ({error.message}){" "}
      <RetryLink onRetry={onRetry} />
    </WarningBox>
  );
}

export const FEATURE_CARD_CLASS = "gap-6 overflow-visible";

export function FeaturePageFrame({ header, children, ...rest }: { header: ReactNode; children: ReactNode } & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6" {...rest}>
      {header}
      <Card padding="lg" className={FEATURE_CARD_CLASS}>
        {children}
      </Card>
    </div>
  );
}

export function PanelLoadingBody({ label }: { label?: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2" {...(label ? { role: "status", "aria-label": label } : { "aria-hidden": true })}>
      {[0, 1, 2, 3].map((field) => (
        <div key={field} className="space-y-2">
          <Skeleton.Line width="5rem" height="h-4" />
          <Skeleton.Line width="100%" height="h-9" />
          <Skeleton.Line width="65%" height="h-3.5" />
        </div>
      ))}
    </div>
  );
}

export function PanelLoading({ label, decorative = false }: { label: string; decorative?: boolean }) {
  return (
    <FeaturePageFrame
      {...(decorative ? { "aria-hidden": true } : { role: "status", "aria-label": label })}
      header={
        <div className="space-y-2">
          <Skeleton.Line width="9rem" height="h-9" />
          <Skeleton.Line width="16rem" height="h-4" />
        </div>
      }
    >
      <PanelLoadingBody />
    </FeaturePageFrame>
  );
}

function noticeStorageKey(pathname: string, code: number): string {
  return `siru:error-note:${pathname}:${code}`;
}

function readNoticeDismissed(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeNoticeDismissed(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
  }
}

export function PanelError({
  error,
  onRetry,
}: {
  error: ApiError;
  onRetry: () => void;
}) {
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);
  const storageKey = noticeStorageKey(pathname, error.status ?? 0);

  useEffect(() => {
    setDismissed(readNoticeDismissed(storageKey));
  }, [storageKey]);

  if (error.status === 401) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle size={16} aria-hidden />
          {error.message}
        </p>
        <Link
          href={`/api/auth/signin?callbackUrl=${encodeURIComponent(pathname)}`}
          className={cn(
            buttonVariants({ variant: "primary", size: "sm" }),
            "w-fit",
          )}
        >
          <LogIn size={14} aria-hidden />
          다시 로그인
        </Link>
      </div>
    );
  }

  const handleDismiss = () => {
    writeNoticeDismissed(storageKey);
    setDismissed(true);
  };

  if (error.retryable) {
    if (dismissed) {
      return (
        <p className="text-xs text-muted-foreground">
          {error.message}{" "}
          <RetryLink onRetry={onRetry} />
        </p>
      );
    }

    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-control border border-warning/30 bg-warning/5 px-4 py-3"
      >
        <div className="min-w-0 flex-1 space-y-1 text-xs text-warning">
          <p className="flex items-center gap-1.5">
            <AlertCircle size={14} aria-hidden className="shrink-0" />
            {error.message}
          </p>
          <RetryLink onRetry={onRetry} />
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={<X size={14} aria-hidden />}
          onClick={handleDismiss}
          aria-label="오류 안내 닫기"
        />
      </div>
    );
  }

  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
      <AlertCircle size={16} aria-hidden />
      {error.message}
    </p>
  );
}

type SaveResult = boolean | void;

const dirtySaveBars = new Map<string, { dirty: boolean; active: boolean; save: () => Promise<SaveResult> }>();

const saveBarListeners = new Set<() => void>();
const instantSaveListeners = new Set<() => void>();

let beforeUnloadBound = false;
let instantSavesInFlight = 0;

function shouldWarnBeforeUnload(): boolean {
  return hasUnsavedSettings() || instantSavesInFlight > 0;
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (shouldWarnBeforeUnload()) {
    event.preventDefault();
  }
}

function syncBeforeUnloadListener() {
  if (typeof window === "undefined") return;
  const shouldBind = shouldWarnBeforeUnload();
  if (shouldBind && !beforeUnloadBound) {
    window.addEventListener("beforeunload", handleBeforeUnload);
    beforeUnloadBound = true;
  } else if (!shouldBind && beforeUnloadBound) {
    window.removeEventListener("beforeunload", handleBeforeUnload);
    beforeUnloadBound = false;
  }
}

function subscribeInstantSaves(listener: () => void): () => void {
  instantSaveListeners.add(listener);
  return () => {
    instantSaveListeners.delete(listener);
  };
}

function notifyInstantSaveListeners() {
  instantSaveListeners.forEach((fn) => fn());
}

export function getInstantSavesInFlight(): number {
  return instantSavesInFlight;
}

export function useInstantSavesInFlight(): number {
  return useSyncExternalStore(subscribeInstantSaves, getInstantSavesInFlight, () => 0);
}

export function trackInstantSave<T>(promise: Promise<T>): Promise<T> {
  instantSavesInFlight += 1;
  syncBeforeUnloadListener();
  notifyInstantSaveListeners();
  const release = () => {
    instantSavesInFlight -= 1;
    syncBeforeUnloadListener();
    notifyInstantSaveListeners();
  };
  promise.then(release, release);
  return promise;
}

function notifySaveBarListeners() {
  syncBeforeUnloadListener();
  saveBarListeners.forEach((fn) => fn());
}

export const SettingsPanelActive = createContext(true);
export const PanelNavIcon = createContext<ReactNode>(null);
export const OpenFeatureMenu = createContext<(() => void) | null>(null);

export function hasUnsavedSettings(): boolean {
  return [...dirtySaveBars.values()].some((entry) => entry.dirty);
}

export function hasUnsavedActiveSettings(): boolean {
  return [...dirtySaveBars.values()].some((entry) => entry.dirty && entry.active);
}

export async function saveActiveSettings(): Promise<boolean> {
  const entries = [...dirtySaveBars.values()].filter((entry) => entry.dirty && entry.active);
  const results = await Promise.all(entries.map((entry) => entry.save()));
  if (results.some((result) => result === false)) return false;
  if (results.every((result) => result === true)) return true;
  await new Promise((resolve) => setTimeout(resolve, 60));
  return !hasUnsavedActiveSettings();
}

export function useHasUnsavedActiveSettings(): boolean {
  const [hasUnsaved, setHasUnsaved] = useState(() => hasUnsavedActiveSettings());

  useEffect(() => {
    const listener = () => setHasUnsaved(hasUnsavedActiveSettings());
    saveBarListeners.add(listener);
    listener();
    return () => {
      saveBarListeners.delete(listener);
    };
  }, []);

  return hasUnsaved;
}

let discardHandler: (() => void) | null = null;

export function registerSettingsDiscardHandler(handler: () => void): () => void {
  discardHandler = handler;
  return () => {
    if (discardHandler === handler) discardHandler = null;
  };
}

export interface SaveBarProps {
  dirty: boolean;
  saving: boolean;
  onSave: () => SaveResult | Promise<SaveResult>;
  onDiscard?: () => void;
  children?: ReactNode;
  active?: boolean;
  blockedReason?: string;
}

export function SaveBar({
  dirty,
  saving,
  onSave,
  onDiscard,
  children,
  active: activeProp,
  blockedReason,
}: SaveBarProps) {
  const id = useId();
  const panelActive = useContext(SettingsPanelActive);
  const active = activeProp ?? panelActive;
  const anchorRef = useRef<HTMLDivElement>(null);
  const islandRef = useRef<HTMLDivElement>(null);
  const islandHadFocusRef = useRef(false);
  const setIslandRef = (node: HTMLDivElement | null) => {
    if (!node && islandHadFocusRef.current) {
      const heading = anchorRef.current?.parentElement?.querySelector<HTMLElement>("h2");
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      islandHadFocusRef.current = false;
    }
    islandRef.current = node;
  };
  const savingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const instantSaving = useInstantSavesInFlight() > 0;
  // 섬은 fixed라 본문을 밀지 않고, 앵커에 높이를 예약하면 설정 패널이 갑자기 커져요.
  const [geometry, setGeometry] = useState({ left: 16, width: 0 });
  const visible = active && (dirty || saving || submitting);
  // 모바일에서는 하단 독 안 저장 행으로 들어가요 (mobile-tab-bar.tsx의 슬롯)
  const docked = useMediaQuery("(max-width: 767px)");
  const [dockSlot, setDockSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setDockSlot(visible && docked ? document.getElementById(DOCK_SAVE_SLOT_ID) : null);
  }, [visible, docked]);

  useLayoutEffect(() => {
    if (!visible || docked) return;
    const update = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const available = Math.max(0, Math.min(rect.width, window.innerWidth - Math.max(16, rect.left) - 16));
      const width = Math.min(available, 760);
      const left = Math.max(16, rect.left) + (available - width) / 2;
      setGeometry((previous) => previous.left === left && previous.width === width ? previous : { left, width });
    };
    update();
    const observer = new ResizeObserver(update);
    if (anchorRef.current) observer.observe(anchorRef.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [visible, docked]);

  const handleSave = async (): Promise<SaveResult> => {
    if (blockedReason || saving || savingRef.current || getInstantSavesInFlight() > 0) return false;
    savingRef.current = true;
    return withPending(setSubmitting, async () => onSave()).finally(() => {
      savingRef.current = false;
    });
  };

  const handleSaveRef = useRef(handleSave);
  useLayoutEffect(() => {
    handleSaveRef.current = handleSave;
  });

  useEffect(() => {
    dirtySaveBars.set(id, { dirty: dirty || saving || submitting, active, save: () => handleSaveRef.current() });
    notifySaveBarListeners();
    return () => {
      dirtySaveBars.delete(id);
      notifySaveBarListeners();
    };
  }, [dirty, saving, submitting, active, id]);

  const busy = saving || submitting;
  const focusHandlers = {
    onFocusCapture: () => { islandHadFocusRef.current = true; },
    onBlurCapture: (event: React.FocusEvent<HTMLDivElement>) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) islandHadFocusRef.current = false;
    },
  };
  const statusText = busy ? "변경 사항을 저장하고 있어요..." : (blockedReason ?? "저장하지 않은 변경 사항이 있어요!");
  const dockedStatusText = busy ? "저장하고 있어요..." : (blockedReason ?? "변경 사항이 있어요");
  const actions = (buttonClass: string) => (
    <div className="flex shrink-0 items-center gap-1.5">
      {children}
      {(onDiscard || discardHandler) && (
        <Button
          variant="ghost"
          size="sm"
          className={cn("px-3", buttonClass)}
          disabled={busy}
          onClick={() => (onDiscard ?? discardHandler)?.()}
        >
          취소
        </Button>
      )}
      <Button
        variant="cta"
        size="sm"
        className={cn("px-4", buttonClass)}
        loading={busy}
        disabled={!dirty || Boolean(blockedReason) || instantSaving}
        onClick={() => void handleSave()}
      >
        <span className="sm:hidden">저장</span>
        <span className="hidden sm:inline">{busy ? "저장 중..." : "변경 사항 저장"}</span>
      </Button>
    </div>
  );

  return (
    <div ref={anchorRef} data-slot="settings-save-island-anchor" aria-hidden className="pointer-events-none absolute inset-x-6 bottom-0 h-0">
      {visible && dockSlot && createPortal(
        <div ref={setIslandRef} data-slot="settings-save-island" data-docked="" {...focusHandlers}
          className="flex items-center justify-between gap-3 border-b border-border-subtle py-2 pl-4 pr-2 text-foreground animate-savebar-in">
          <p role="status" className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{dockedStatusText}</p>
          {actions("h-11")}
        </div>,
        dockSlot,
      )}
      {visible && !docked && <Portal>
        <div ref={setIslandRef} data-slot="settings-save-island" {...focusHandlers}
          className="fixed bottom-(--float-bottom) left-(--island-left) z-(--z-savebar) flex w-(--island-width) items-center justify-between gap-3 rounded-card bg-surface-3 py-2 pl-4 pr-2 text-foreground shadow-lg animate-savebar-in"
          style={{ "--island-left": `${geometry.left}px`, "--island-width": `${geometry.width}px` } as React.CSSProperties}>
          <p role="status" className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{statusText}</p>
          {actions("h-9 pointer-coarse:h-11")}
        </div>
      </Portal>}
    </div>
  );
}
