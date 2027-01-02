"use client";

import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { DOCK_SAVE_SLOT_ID } from "@/components/navbar/links";
import { Portal } from "@/components/overlay/portal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMaxWidth } from "@/hooks/use-window-class";
import { cn } from "@/lib/utils";
import { withPending } from "@/lib/with-pending";

import {
  getInstantSavesInFlight,
  registerDirtySaveBar,
  type SaveResult,
  useInstantSavesInFlight,
  useRegisteredDiscardHandler,
} from "./settings-dirty-store";

export const SettingsPanelActive = createContext(true);
export const SettingsPanelKey = createContext<string | null>(null);
/** The tab's name, so a message about a hidden tab says which one it means. */
export const SettingsPanelName = createContext<string | null>(null);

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
  const panelKey = useContext(SettingsPanelKey);
  const panelName = useContext(SettingsPanelName);
  const active = panelActive && (activeProp ?? true);
  const anchorRef = useRef<HTMLDivElement>(null);
  const islandRef = useRef<HTMLDivElement>(null);
  const islandHadFocusRef = useRef(false);
  const setIslandRef = (node: HTMLDivElement | null) => {
    if (!node && islandHadFocusRef.current) {
      const heading = anchorRef.current?.parentElement?.querySelector<HTMLElement>("h2");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      islandHadFocusRef.current = false;
    }
    islandRef.current = node;
  };
  const savingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const instantSaving = useInstantSavesInFlight() > 0;
  // 섬은 fixed라 본문을 밀지 않고, 앵커에 높이를 예약하면 설정 패널이 갑자기 커져요.
  const [geometry, setGeometry] = useState({ left: 16, width: 0 });
  const visible = active && (dirty || saving || submitting);
  // 모바일에서는 하단 독 안 저장 행으로 들어가요 (mobile-tab-bar.tsx의 슬롯)
  const docked = useMaxWidth("md");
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
      setGeometry((previous) => (previous.left === left && previous.width === width ? previous : { left, width }));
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
    return registerDirtySaveBar(id, {
      dirty: dirty || saving || submitting,
      active,
      panelKey,
      save: () => handleSaveRef.current(),
      blockedReason: blockedReason && panelName ? `${panelName}: ${blockedReason}` : blockedReason,
    });
  }, [dirty, saving, submitting, active, id, panelKey, blockedReason, panelName]);

  const busy = saving || submitting;
  const focusHandlers = {
    onFocusCapture: () => {
      islandHadFocusRef.current = true;
    },
    onBlurCapture: (event: React.FocusEvent<HTMLDivElement>) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) {
        islandHadFocusRef.current = false;
      }
    },
  };
  const statusContent = busy ? (
    "저장하고 있어요..."
  ) : (
    <>
      <span className="sm:hidden">변경 사항이 있어요.</span>
      <span className="hidden sm:inline">저장하지 않은 변경 사항이 있어요.</span>
    </>
  );
  const registeredDiscard = useRegisteredDiscardHandler();
  const actions = (buttonClass: string) => (
    <div className="flex shrink-0 items-center gap-1.5">
      {children}
      {(onDiscard || registeredDiscard) && (
        <Button
          variant="ghost"
          size="sm"
          className={cn("whitespace-nowrap px-3", buttonClass)}
          disabled={busy}
          onClick={() => (onDiscard ?? registeredDiscard)?.()}
        >
          취소
        </Button>
      )}
      <Button
        variant="cta"
        size="sm"
        className={cn("whitespace-nowrap px-4", buttonClass)}
        loading={busy}
        disabled={!dirty || instantSaving}
        onClick={() => (blockedReason ? setBlockedOpen(true) : void handleSave())}
      >
        <span className="sm:hidden">저장</span>
        <span className="hidden sm:inline">{busy ? "저장 중..." : "변경 사항 저장"}</span>
      </Button>
    </div>
  );

  return (
    <>
      <div
        ref={anchorRef}
        data-slot="settings-save-island-anchor"
        aria-hidden
        className="pointer-events-none absolute inset-x-6 bottom-0 h-0"
      />
      <Dialog open={blockedOpen && Boolean(blockedReason)} onOpenChange={setBlockedOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>아직 저장할 수 없어요</DialogTitle>
            <DialogDescription>{blockedReason}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="cta" className="min-h-11" onClick={() => setBlockedOpen(false)}>
              확인
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {visible && dockSlot && createPortal(
        <div
          ref={setIslandRef}
          data-slot="settings-save-island"
          data-docked=""
          {...focusHandlers}
          className="flex items-center justify-between gap-2 border-b border-border-subtle py-2 pl-4 pr-2 text-foreground animate-savebar-in"
        >
          <p role="status" className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{statusContent}</p>
          {actions("h-11")}
        </div>,
        dockSlot,
      )}
      {visible && !docked && (
        <Portal>
          <div
            ref={setIslandRef}
            data-slot="settings-save-island"
            {...focusHandlers}
            className="fixed bottom-(--float-bottom) left-(--island-left) z-(--z-savebar) flex w-(--island-width) items-center justify-between gap-3 rounded-card bg-surface-3 py-2 pl-4 pr-2 text-foreground shadow-lg animate-savebar-in"
            style={{ "--island-left": `${geometry.left}px`, "--island-width": `${geometry.width}px` } as React.CSSProperties}
          >
            <p role="status" className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{statusContent}</p>
            {actions("h-9 pointer-coarse:h-11")}
          </div>
        </Portal>
      )}
    </>
  );
}
