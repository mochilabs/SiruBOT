"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  emptyFilterState,
  EQ_BAND_COUNT,
  FILTER_TOGGLES,
  type FilterToggle,
  isFilterStateEmpty,
  isFlatEq,
  normalizeEq,
  normalizeToggles,
  SPATIAL_SOUNDS,
  type SpatialAudioState,
} from "@sirubot/utils/audioFilters";
import type { PlayerWebControlAction } from "@sirubot/utils/playerWeb";
import { ChevronRight, SlidersHorizontal } from "lucide-react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import { RefreshSpinIcon } from "@/components/motion/ui-icons";
import { Button } from "@/components/ui/button";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { useToast } from "@/components/ui/toast";
import { useMinWidth } from "@/hooks/use-window-class";

import { EqCurvePreview, FilterEqGraph } from "./filter-eq-graph";
import { FilterPresetManager } from "./filter-preset-manager";
import {
  CONTROL_BLOCKED_HINT,
  type PlayerCommandParams,
  sendPlayerCommand,
  VOICE_CONTEXT_REFRESH_MS,
} from "./player-command";
import { SpatialAudioSection } from "./spatial-audio-section";
import { useVoiceContext } from "./voice-context";

// Several band edits (or a held arrow key) collapse into one request; the command route is rate-limited.
const EQ_SEND_DEBOUNCE_MS = 600;
const TOGGLE_SEND_DEBOUNCE_MS = 300;
const EQ_SETTLE_TIMEOUT_MS = 3000;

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
  const [modalOpen, setModalOpen] = useState(false);
  const isDesktop = useMinWidth("sm");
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

  const sendEqRef = useRef(sendEq);
  useEffect(() => {
    sendEqRef.current = sendEq;
  });
  useEffect(() => {
    return () => {
      // Leaving the panel mid-debounce must not silently discard the last EQ edit.
      if (eqDebounceTimerRef.current) {
        clearTimeout(eqDebounceTimerRef.current);
        eqDebounceTimerRef.current = null;
        const pending = draftEqRef.current;
        if (pending) void sendEqRef.current(pending);
      }
      if (eqSettleTimerRef.current) clearTimeout(eqSettleTimerRef.current);
    };
  }, []);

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

  // Shares the toggle chain so a reset sent right after this change still lands last.
  const handleSpatialChange = (change: Partial<SpatialAudioState>): Promise<boolean> => {
    const task = async () => {
      const result = await sendPlayerCommand(guildId, "filter-spatial", { spatial: change });
      if (!result.ok) {
        toast.error(result.message ?? "공간 음향을 바꾸지 못했어요.");
        void refreshVoiceContext();
      }
      return result.ok;
    };
    const sent = toggleChainRef.current.then(task, task);
    toggleChainRef.current = sent;
    return sent;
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
      spatial: serverFilters.spatial,
    });

  const filterSummary = summarizeFilters({
    toggles: serverToggles,
    presetName: serverFilters.eqPreset?.name ?? null,
    eqAdjusted: !isFlatEq(displayedEq),
    modified: isModified,
    spatial: serverFilters.spatial,
  });

  const eqLabel = `${isFlatEq(displayedEq) ? "평탄" : (serverFilters.eqPreset?.name ?? "직접 조정")}${isModified ? " (수정됨)" : ""}`;

  return (
    <section aria-label="오디오 필터" className="border-t border-border-subtle pt-5">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setModalOpen(true)}
        className="group -mx-3 flex min-h-14 w-[calc(100%+1.5rem)] cursor-pointer items-center gap-3 rounded-row px-3 py-2 text-left transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">오디오 필터</span>
          <span className="block truncate text-xs text-muted-foreground">
            {filterSummary.length === 0 ? "꺼짐" : filterSummary.join(", ")}
          </span>
        </span>
        <EqCurvePreview bands={displayedEq} className="h-8 w-20 shrink-0" />
        <ChevronRight
          size={16}
          aria-hidden
          className="shrink-0 text-muted-foreground transition-colors duration-fast group-hover:text-foreground"
        />
      </button>

      <ResponsiveModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="오디오 필터"
        dialogClassName="sm:max-w-2xl"
        sheetClassName="max-h-[90dvh]"
        footer={
          <>
            <Button
              variant="ghost"
              icon={<RefreshSpinIcon burstKey={resetBurst} size={14} />}
              disabled={controlsDisabled || commandPending || filtersEmpty}
              onClick={() => void handleReset()}
            >
              초기화
            </Button>
            <Button variant="primary" onClick={() => setModalOpen(false)}>
              완료
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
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
                  variant={active ? "state-toggle" : "secondary"}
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

          <SpatialAudioSection spatial={serverFilters.spatial} disabled={controlsDisabled || commandPending} onChange={handleSpatialChange} />

          <div className="flex flex-col gap-3 border-t border-border-subtle pt-5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold text-foreground">이퀄라이저</h3>
              <span className="truncate text-xs text-muted-foreground">{eqLabel}</span>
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
                  disabled={controlsDisabled || isFlatEq(displayedEq)}
                  onClick={() => handleEqCommit(Array.from({ length: EQ_BAND_COUNT }, () => 0))}
                >
                  평탄하게
                </Button>
              }
            />
            <FilterEqGraph
              bands={displayedEq}
              disabled={controlsDisabled}
              size={isDesktop ? "default" : "tall"}
              onDragStart={handleDragStart}
              onDraftChange={handleDraftChange}
              onCommit={handleEqCommit}
            />
          </div>
        </div>
      </ResponsiveModal>
    </section>
  );
}

function summarizeFilters({
  toggles,
  presetName,
  eqAdjusted,
  modified,
  spatial,
}: {
  toggles: readonly FilterToggle[];
  presetName: string | null;
  eqAdjusted: boolean;
  modified: boolean;
  spatial: SpatialAudioState | undefined;
}): string[] {
  const parts: string[] = FILTER_TOGGLES.filter((t) => toggles.includes(t.name)).map((t) => t.label);
  if (spatial?.enabled) parts.push(`공간 음향 ${SPATIAL_SOUNDS.find(({ id }) => id === spatial.sound)?.label ?? ""}`.trim());
  if (presetName) parts.push(modified ? `EQ ${presetName} (수정됨)` : `EQ ${presetName}`);
  else if (eqAdjusted) parts.push("EQ 직접 조정");
  return parts;
}
