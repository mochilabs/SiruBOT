"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  emptyFilterState,
  EQ_BAND_COUNT,
  FILTER_TOGGLES,
  type FilterToggle,
  isFilterStateEmpty,
  isFlatEq,
  normalizeEq,
  normalizeToggles,
} from "@sirubot/utils/audioFilters";
import type { PlayerWebControlAction } from "@sirubot/utils/playerWeb";
import { ChevronRight, SlidersHorizontal } from "lucide-react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import { ExpandChevron } from "@/components/motion/form-icons";
import { RefreshSpinIcon } from "@/components/motion/ui-icons";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

import { EqCurvePreview, FilterEqGraph } from "./filter-eq-graph";
import { FilterPresetManager } from "./filter-preset-manager";
import {
  CONTROL_BLOCKED_HINT,
  type PlayerCommandParams,
  sendPlayerCommand,
  VOICE_CONTEXT_REFRESH_MS,
} from "./player-command";
import { useVoiceContext } from "./voice-context";

// Several band edits (or a held arrow key) collapse into one request; the command route is rate-limited.
const EQ_SEND_DEBOUNCE_MS = 600;
const TOGGLE_SEND_DEBOUNCE_MS = 300;
const EQ_SETTLE_TIMEOUT_MS = 3000;
const OPEN_STORAGE_KEY = "sirubot:player:filter-panel-open";

function readStoredOpen(): boolean | null {
  try {
    const stored = window.localStorage.getItem(OPEN_STORAGE_KEY);
    return stored === null ? null : stored === "1";
  } catch {
    return null;
  }
}

function storeOpen(open: boolean) {
  try {
    window.localStorage.setItem(OPEN_STORAGE_KEY, open ? "1" : "0");
  } catch {
    // Storage blocked (private mode etc.): the panel just forgets its state.
  }
}

function bandsEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

interface FilterPanelProps {
  state: LivePlayerState;
  guildId: string;
  unavailable?: boolean;
}

export function FilterPanel({
  state,
  guildId,
  unavailable = false,
}: FilterPanelProps) {
  const toast = useToast();
  const { data: voiceData, mutate: refreshVoiceContext } = useVoiceContext(
    guildId,
    { refreshInterval: VOICE_CONTEXT_REFRESH_MS },
  );
  const controlBlocked = voiceData?.voice ? !voiceData.voice.canControl : false;
  const [commandPending, setCommandPending] = useState(false);
  const [open, setOpen] = useState(true);
  const [eqSheetOpen, setEqSheetOpen] = useState(false);
  const bodyId = useId();

  useEffect(() => {
    const stored = readStoredOpen();
    if (stored !== null) setOpen(stored);
    else if (window.matchMedia("(max-width: 639px)").matches) setOpen(false);
  }, []);

  const toggleOpen = () => {
    setOpen((prev) => {
      storeOpen(!prev);
      return !prev;
    });
  };
  const controlsDisabled = unavailable || controlBlocked;

  const serverFilters = state.filters ?? emptyFilterState();
  const serverToggles = normalizeToggles(serverFilters.toggles);
  const serverEq = normalizeEq(serverFilters.eq);
  const serverEqSignature = serverEq.join(",");

  const [draftEq, setDraftEq] = useState<number[] | null>(null);
  const draftEqRef = useRef<number[] | null>(null);
  const isDraggingRef = useRef(false);
  const eqInFlightRef = useRef(0);
  const eqDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const eqSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateDraftEq = useCallback((next: number[] | null) => {
    draftEqRef.current = next;
    setDraftEq(next);
  }, []);

  useEffect(() => {
    return () => {
      // Leaving the panel mid-debounce must not silently discard the last EQ edit.
      if (eqDebounceTimerRef.current) {
        clearTimeout(eqDebounceTimerRef.current);
        eqDebounceTimerRef.current = null;
        const pending = draftEqRef.current;
        if (pending) void sendEq(pending);
      }
      if (eqSettleTimerRef.current) clearTimeout(eqSettleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (unavailable) {
      isDraggingRef.current = false;
      if (eqDebounceTimerRef.current) clearTimeout(eqDebounceTimerRef.current);
      if (eqSettleTimerRef.current) clearTimeout(eqSettleTimerRef.current);
      updateDraftEq(null);
    }
  }, [unavailable, updateDraftEq]);

  // Reconcile SSE updates when the user is not mid-drag and no EQ send is in flight.
  useEffect(() => {
    if (!isDraggingRef.current && eqInFlightRef.current === 0 && !eqDebounceTimerRef.current) {
      updateDraftEq(null);
    }
  }, [serverEqSignature, updateDraftEq]);

  const displayedEq = draftEq ?? serverEq;
  const isModified =
    (serverFilters.eqPreset?.modified ?? false) ||
    (draftEq !== null && !bandsEqual(draftEq, serverEq));

  const sendEq = async (bands: number[]) => {
    if (eqSettleTimerRef.current) clearTimeout(eqSettleTimerRef.current);
    eqInFlightRef.current += 1;
    const normalized = normalizeEq(bands);
    const result = await sendPlayerCommand(guildId, "filter-eq", {
      bands: normalized,
    }).finally(() => {
      eqInFlightRef.current -= 1;
    });
    if (eqInFlightRef.current > 0) return;
    if (!result.ok) {
      toast.error(result.message ?? "EQ를 적용하지 못했어요.");
      void refreshVoiceContext();
      if (!isDraggingRef.current) updateDraftEq(null);
      return;
    }
    eqSettleTimerRef.current = setTimeout(() => {
      if (!isDraggingRef.current && eqInFlightRef.current === 0) {
        updateDraftEq(null);
      }
    }, EQ_SETTLE_TIMEOUT_MS);
  };

  const handleDragStart = () => {
    if (controlsDisabled) return;
    isDraggingRef.current = true;
  };

  const handleDraftChange = (bands: number[]) => {
    if (controlsDisabled) return;
    updateDraftEq(normalizeEq(bands));
  };

  const handleEqCommit = (bands: number[]) => {
    isDraggingRef.current = false;
    if (controlsDisabled) return;
    updateDraftEq(normalizeEq(bands));
    if (eqDebounceTimerRef.current) clearTimeout(eqDebounceTimerRef.current);
    eqDebounceTimerRef.current = setTimeout(() => {
      eqDebounceTimerRef.current = null;
      const pending = draftEqRef.current;
      if (pending) void sendEq(pending);
    }, EQ_SEND_DEBOUNCE_MS);
  };

  // Promise.finally instead of try/finally: React Compiler skips components that use try/finally.
  const runFilterCommand = async (
    action: PlayerWebControlAction,
    params: PlayerCommandParams | undefined,
    failMessage: string,
  ) => {
    setCommandPending(true);
    const result = await sendPlayerCommand(guildId, action, params).finally(() => setCommandPending(false));
    if (!result.ok) {
      toast.error(result.message ?? failMessage);
      void refreshVoiceContext();
    }
  };

  const [toggleGuess, setToggleGuess] = useState<FilterToggle[] | null>(null);
  const displayedToggles = toggleGuess ?? serverToggles;
  const displayedTogglesRef = useRef(displayedToggles);
  displayedTogglesRef.current = displayedToggles;
  const toggleChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const serverToggleSignature = serverToggles.join(",");

  useEffect(() => {
    setToggleGuess((prev) => (prev && prev.join(",") === serverToggleSignature ? null : prev));
  }, [serverToggleSignature]);
  useEffect(() => {
    if (!toggleGuess) return;
    const timer = setTimeout(() => setToggleGuess(null), 3000);
    return () => clearTimeout(timer);
  }, [toggleGuess]);

  const toggleSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTogglesRef = useRef<FilterToggle[] | null>(null);

  const flushToggles = useCallback(() => {
    toggleSendTimerRef.current = null;
    const nextToggles = pendingTogglesRef.current;
    pendingTogglesRef.current = null;
    if (!nextToggles) return;
    const task = async () => {
      const result = await sendPlayerCommand(guildId, "filter-toggles", { toggles: nextToggles });
      if (!result.ok) {
        toast.error(result.message ?? "필터를 변경하지 못했어요.");
        setToggleGuess(null);
        void refreshVoiceContext();
      }
    };
    toggleChainRef.current = toggleChainRef.current.then(task, task);
  }, [guildId, refreshVoiceContext, toast]);

  useEffect(() => {
    return () => {
      if (toggleSendTimerRef.current) {
        clearTimeout(toggleSendTimerRef.current);
        flushToggles();
      }
    };
  }, [flushToggles]);

  const handleToggle = (toggleName: FilterToggle) => {
    if (controlsDisabled) return;
    const current = displayedTogglesRef.current;
    const nextToggles = current.includes(toggleName)
      ? current.filter((t) => t !== toggleName)
      : normalizeToggles([...current, toggleName]);
    setToggleGuess(nextToggles);
    pendingTogglesRef.current = nextToggles;
    if (toggleSendTimerRef.current) clearTimeout(toggleSendTimerRef.current);
    toggleSendTimerRef.current = setTimeout(flushToggles, TOGGLE_SEND_DEBOUNCE_MS);
  };

  const discardDraftEq = () => {
    // A toggle still inside its debounce window was a real edit made before this command:
    // send it first (chained, so it lands before the preset/reset) instead of dropping it.
    if (toggleSendTimerRef.current) {
      clearTimeout(toggleSendTimerRef.current);
      flushToggles();
    }
    setToggleGuess(null);
    if (eqDebounceTimerRef.current) {
      clearTimeout(eqDebounceTimerRef.current);
      eqDebounceTimerRef.current = null;
    }
    updateDraftEq(null);
  };

  const [resetBurst, setResetBurst] = useState(0);

  const handleReset = async () => {
    if (controlsDisabled || commandPending) return;
    setResetBurst((n) => n + 1);
    discardDraftEq();
    await toggleChainRef.current;
    await runFilterCommand("filter-reset", undefined, "필터를 초기화하지 못했어요.");
  };

  const handleApplyBuiltin = async (presetId: string) => {
    if (controlsDisabled || commandPending) return;
    discardDraftEq();
    await toggleChainRef.current;
    await runFilterCommand("filter-preset-builtin", { presetId }, "프리셋을 적용하지 못했어요.");
  };

  const handleApplyUser = async (presetId: string) => {
    if (controlsDisabled || commandPending) return;
    discardDraftEq();
    await toggleChainRef.current;
    await runFilterCommand("filter-preset-user", { presetId }, "프리셋을 적용하지 못했어요.");
  };

  const filtersEmpty =
    draftEq === null &&
    isFilterStateEmpty({
      toggles: serverToggles,
      eq: serverEq,
      eqPreset: serverFilters.eqPreset,
    });

  const filterSummary = summarizeFilters({
    toggles: serverToggles,
    presetName: serverFilters.eqPreset?.name ?? null,
    eqAdjusted: !isFlatEq(displayedEq),
    modified: isModified,
  });

  return (
    <section
      aria-label="오디오 필터"
      className="flex flex-col gap-4 border-t border-border-subtle pt-5"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggleOpen}
          className="group flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-primary-text" aria-hidden />
          <span className="shrink-0 text-sm font-semibold text-foreground">오디오 필터</span>
          {/* Only useful while collapsed: when open, the toggles and presets below already show it. */}
          <span className={cn("flex min-w-0 flex-1 items-center gap-1 overflow-hidden", open && "invisible")}>
            {filterSummary.length === 0 ? (
              <span className="text-xs font-medium text-muted-foreground">꺼짐</span>
            ) : (
              filterSummary.map((label) => (
                <span
                  key={label}
                  className="shrink-0 whitespace-nowrap rounded-full bg-surface-3 px-2 py-0.5 text-xs font-medium text-primary-text"
                >
                  {label}
                </span>
              ))
            )}
          </span>
          <ExpandChevron
            open={open}
            className="shrink-0 text-muted-foreground transition-colors duration-fast group-hover:text-foreground"
          />
        </button>
      </div>

      <div id={bodyId} hidden={!open} className="flex flex-col gap-4">
      {controlBlocked && (
        <p role="status" className="text-xs text-muted-foreground">
          {CONTROL_BLOCKED_HINT}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center" role="group" aria-label="음향 효과">
        {FILTER_TOGGLES.map((toggle) => {
          const active = displayedToggles.includes(toggle.name);
          return (
            <Button
              key={toggle.name}
              variant="state-toggle"
              size="sm"
              active={active}
              aria-pressed={active}
              disabled={controlsDisabled}
              title={toggle.description}
              onClick={() => handleToggle(toggle.name)}
            >
              {toggle.label}
            </Button>
          );
        })}
      </div>

      <FilterPresetManager
        guildId={guildId}
        currentBands={displayedEq}
        activePreset={serverFilters.eqPreset}
        isModified={isModified}
        disabled={controlsDisabled || commandPending}
        onApplyBuiltin={handleApplyBuiltin}
        onApplyUser={handleApplyUser}
        trailing={
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshSpinIcon burstKey={resetBurst} size={14} />}
            disabled={controlsDisabled || commandPending || filtersEmpty}
            onClick={() => void handleReset()}
            title="필터 초기화"
          >
            <span className="sr-only sm:not-sr-only">초기화</span>
          </Button>
        }
      />

      <div className="hidden sm:block">
        <FilterEqGraph
          bands={displayedEq}
          disabled={controlsDisabled}
          onDragStart={handleDragStart}
          onDraftChange={handleDraftChange}
          onCommit={handleEqCommit}
        />
      </div>

      <Sheet open={eqSheetOpen} onOpenChange={setEqSheetOpen}>
        <SheetTrigger
          render={
            <button
              type="button"
              className="flex min-h-14 w-full items-center gap-3 rounded-control bg-surface-1 px-3 py-2 text-left shadow-control-boundary transition-[background-color,transform] duration-fast hover:bg-surface-3 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
            >
              <EqCurvePreview bands={displayedEq} className="h-9 w-24 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">이퀄라이저</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {isFlatEq(displayedEq) ? "평탄" : (serverFilters.eqPreset?.name ?? "직접 조정")}{isModified ? " (수정됨)" : ""} · 눌러서 조정
                </span>
              </span>
              <ChevronRight size={16} aria-hidden className="shrink-0 text-muted-foreground" />
            </button>
          }
        />
        <SheetContent
          side="bottom"
          className="max-h-[90dvh] overflow-y-auto rounded-t-dialog pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="px-4 pt-5 pb-0">
            <SheetTitle>이퀄라이저</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-4">
            {controlBlocked && (
              <p role="status" className="text-xs text-muted-foreground">
                {CONTROL_BLOCKED_HINT}
              </p>
            )}
            <FilterEqGraph
              bands={displayedEq}
              disabled={controlsDisabled}
              size="tall"
              onDragStart={handleDragStart}
              onDraftChange={handleDraftChange}
              onCommit={handleEqCommit}
            />
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                disabled={controlsDisabled || isFlatEq(displayedEq)}
                onClick={() => handleEqCommit(Array.from({ length: EQ_BAND_COUNT }, () => 0))}
              >
                평탄하게
              </Button>
              <SheetClose render={<Button variant="primary" className="flex-1" />}>완료</SheetClose>
            </div>
          </div>
        </SheetContent>
      </Sheet>
      </div>
    </section>
  );
}

function summarizeFilters({
  toggles,
  presetName,
  eqAdjusted,
  modified,
}: {
  toggles: readonly FilterToggle[];
  presetName: string | null;
  eqAdjusted: boolean;
  modified: boolean;
}): string[] {
  const parts: string[] = FILTER_TOGGLES.filter((t) => toggles.includes(t.name)).map((t) => t.label);
  if (presetName) parts.push(modified ? `EQ ${presetName} (수정됨)` : `EQ ${presetName}`);
  else if (eqAdjusted) parts.push("EQ 직접 조정");
  return parts;
}
