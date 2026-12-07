"use client";

import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { AlertCircle, ChevronLeft, ChevronRight, ChevronsUpDown, LogIn, X } from "lucide-react";

import { motionFast } from "@/components/motion/durations";
import { EASE_OUT_EXPO } from "@/components/motion/tokens";
import { Portal } from "@/components/overlay/portal";
import { InfoBox, WarningBox } from "@/components/primitives/notice-box";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiError } from "@/lib/api-error";
import { cn } from "@/lib/utils";
import { withPending } from "@/lib/with-pending";

import { useFeatureSwitcher, useRegisterPanelHeader } from "./feature-switcher";
import { GuildIcon } from "./guild-icon";

const NAVBAR_HEIGHT_PX = 64;

function StickyMobileTitleBar({
  visible,
  icon,
  title,
  onBack,
  onOpenSwitcher,
}: {
  visible: boolean;
  icon: ReactNode;
  title: string;
  onBack: () => void;
  onOpenSwitcher: () => void;
}) {
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <Portal>
      <AnimatePresence>
        {visible && (
          <m.div
            key="sticky-mobile-title-bar"
            data-slot="sticky-mobile-title-bar"
            role="region"
            aria-label={`${title} 상단 바`}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: reducedMotion ? 0 : motionFast, ease: EASE_OUT_EXPO }}
            className="fixed inset-x-0 top-(--navbar-h) z-(--z-float) flex items-center gap-1 border-b border-border-subtle bg-background px-2 py-1 lg:hidden"
          >
            <Button
              variant="ghost"
              size="icon-sm"
              icon={<ChevronLeft size={18} aria-hidden />}
              onClick={onBack}
              aria-label="기능 목록으로 돌아가기"
              className="shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            />
            <button
              type="button"
              onClick={onOpenSwitcher}
              aria-label={`기능 바꾸기, 현재 ${title}`}
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-control px-2 py-1.5 text-left text-sm font-bold tracking-[-0.01em] text-foreground transition-control duration-fast hover:bg-surface-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              <span aria-hidden className="flex size-4 shrink-0 items-center justify-center text-primary-text [&>svg]:size-4">
                {icon}
              </span>
              <span className="truncate">{title}</span>
              <ChevronsUpDown size={14} aria-hidden className="shrink-0 text-muted-foreground" />
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </Portal>
  );
}

export function PanelHeader({
  icon,
  title,
  description,
  action,
  placeholder = false,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  placeholder?: boolean;
}) {
  const switcher = useFeatureSwitcher();
  const panelActive = useContext(SettingsPanelActive);
  const headerRef = useRef<HTMLElement>(null);
  const [scrolledPast, setScrolledPast] = useState(false);
  const backToList = switcher?.backToList;
  const stickyEligible = Boolean(switcher && backToList && panelActive && !placeholder);
  const placeholderRef = useRef<HTMLElement>(null);
  useRegisterPanelHeader(placeholder ? placeholderRef : headerRef);

  useEffect(() => {
    if (!stickyEligible) {
      setScrolledPast(false);
      return;
    }
    const node = headerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const rect = entry.boundingClientRect;
        const hidden = rect.width === 0 && rect.height === 0 && rect.top === 0;
        setScrolledPast(!hidden && !entry.isIntersecting && rect.top < NAVBAR_HEIGHT_PX);
      },
      { threshold: 0, rootMargin: `-${NAVBAR_HEIGHT_PX}px 0px 0px 0px` },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [stickyEligible]);

  const serverChip = switcher?.guild && (
    <button
      type="button"
      onClick={() => switcher.setOpen(true)}
      aria-label={`서버 바꾸기, 현재 ${switcher.guild.name}`}
      className="-mr-2 ml-auto flex min-h-9 w-fit min-w-0 max-w-full items-center gap-2 rounded-menu px-2 text-sm font-medium text-muted-foreground transition-control hover:bg-surface-2 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 lg:hidden"
    >
      <GuildIcon guild={switcher.guild} className="size-5 text-[10px]" />
      <span className="truncate">{switcher.guild.name}</span>
      <ChevronRight size={14} aria-hidden className="shrink-0" />
    </button>
  );
  const withBackRow = Boolean(switcher && backToList);

  const header = (
    <header ref={headerRef} className="flex min-w-0 flex-col gap-1 break-words">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {switcher && (
          <h2 className="min-w-0 text-xl font-bold tracking-[-0.02em] text-foreground lg:hidden">
            <button
              type="button"
              onClick={() => switcher.setOpen(true)}
              aria-label={`기능 바꾸기, 현재 ${title}`}
              className="-mx-2 inline-flex items-center gap-1.5 rounded-menu px-2 py-0.5 text-left transition-control hover:bg-surface-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span aria-hidden className="flex size-5 shrink-0 items-center justify-center text-primary-text sm:hidden [&>svg]:size-5">
                {icon}
              </span>
              {title}
              <ChevronsUpDown size={14} aria-hidden className="shrink-0 text-muted-foreground" />
            </button>
          </h2>
        )}
        <h2 className={cn("min-w-0 text-2xl font-bold tracking-[-0.02em] text-foreground", switcher && "hidden lg:block")}>{title}</h2>
        {action && <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center gap-2">{action}</div>}
        {!withBackRow && serverChip}
      </div>
      {description && <p className="text-sm font-medium text-muted-foreground/90">{description}</p>}
    </header>
  );
  if (!switcher || !backToList) return header;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <Button variant="ghost" size="sm" icon={<ChevronLeft size={16} aria-hidden />} onClick={backToList} className="-ml-2 w-fit shrink-0 pointer-coarse:min-h-11">
          기능 목록
        </Button>
        {serverChip}
      </div>
      {header}
      {stickyEligible && (
        <StickyMobileTitleBar
          visible={scrolledPast}
          icon={icon}
          title={title}
          onBack={backToList}
          onOpenSwitcher={() => switcher.setOpen(true)}
        />
      )}
    </div>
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

const MOBILE_CARD_DROP = "max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none";

export const FEATURE_CARD_CLASS = `gap-6 overflow-visible ${MOBILE_CARD_DROP}`;

export function PanelLoading({ label, decorative = false }: { label: string; decorative?: boolean }) {
  return (
    <Card padding="lg" className={MOBILE_CARD_DROP} {...(decorative ? { "aria-hidden": true } : { role: "status", "aria-label": label })}>
      <div className="space-y-6">
        <div className="flex items-start gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-control" />
          <div className="min-w-0 space-y-1.5">
            <Skeleton.Line width="9rem" height="h-5" />
            <Skeleton.Line width="16rem" height="h-4" />
          </div>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          {[0, 1, 2, 3].map((field) => (
            <div key={field} className="space-y-2">
              <Skeleton.Line width="5rem" height="h-4" />
              <Skeleton.Line width="100%" height="h-9" />
              <Skeleton.Line width="65%" height="h-3.5" />
            </div>
          ))}
        </div>
      </div>
    </Card>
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
      <Card padding="lg" className={cn("gap-3", MOBILE_CARD_DROP)}>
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
      </Card>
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
    <Card padding="lg" className={cn("gap-3", MOBILE_CARD_DROP)}>
      <p className="flex items-center gap-2 text-sm text-destructive">
        <AlertCircle size={16} aria-hidden />
        {error.message}
      </p>
    </Card>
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

  useLayoutEffect(() => {
    if (!visible) return;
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
  }, [visible]);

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

  return (
    <div ref={anchorRef} data-slot="settings-save-island-anchor" aria-hidden className="pointer-events-none absolute inset-x-6 bottom-0 h-0">
      {visible && <Portal>
        <div ref={setIslandRef} data-slot="settings-save-island"
          onFocusCapture={() => { islandHadFocusRef.current = true; }}
          onBlurCapture={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) islandHadFocusRef.current = false;
          }}
          className="fixed bottom-[calc(max(var(--tabbar-h),0.75rem)+0.25rem+env(safe-area-inset-bottom))] left-4 right-4 z-(--z-savebar) flex items-center justify-between gap-3 rounded-card bg-surface-3 py-2 pl-4 pr-2 text-foreground shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 duration-fast md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] md:left-[var(--island-left)] md:right-auto md:w-[var(--island-width)]"
          style={{ "--island-left": `${geometry.left}px`, "--island-width": `${geometry.width}px` } as React.CSSProperties}>
          <p role="status" className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground sm:text-sm">
            {saving || submitting ? "변경 사항을 저장하고 있어요..." : (blockedReason ?? "저장하지 않은 변경 사항이 있어요!")}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {children}
            {(onDiscard || discardHandler) && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-3"
                disabled={saving || submitting}
                onClick={() => (onDiscard ?? discardHandler)?.()}
              >
                취소
              </Button>
            )}
            <Button
              variant="cta"
              size="sm"
              className="h-8 px-3.5"
              loading={saving || submitting}
              disabled={!dirty || Boolean(blockedReason) || instantSaving}
              onClick={() => void handleSave()}
            >
              <span className="sm:hidden">저장</span>
              <span className="hidden sm:inline">{saving || submitting ? "저장 중..." : "변경 사항 저장"}</span>
            </Button>
          </div>
        </div>
      </Portal>}
    </div>
  );
}
