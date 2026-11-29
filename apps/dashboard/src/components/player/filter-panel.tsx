"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  emptyFilterState,
  EQ_BAND_COUNT,
  FILTER_TOGGLES,
  type FilterToggle,
  isFilterStateEmpty,
  normalizeEq,
  normalizeToggles,
} from "@sirubot/utils/audioFilters";
import { RotateCcw, SlidersHorizontal } from "lucide-react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

import { FilterEqSliders } from "./filter-eq-sliders";
import { FilterPresetManager } from "./filter-preset-manager";
import {
  CONTROL_BLOCKED_HINT,
  sendPlayerCommand,
  VOICE_CONTEXT_REFRESH_MS,
} from "./player-command";
import { useVoiceContext } from "./voice-context";

const EQ_SEND_DEBOUNCE_MS = 250;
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
  const controlsDisabled = unavailable || controlBlocked;

  const serverFilters = useMemo(
    () => state.filters ?? emptyFilterState(),
    [state.filters],
  );
  const serverToggles = useMemo(
    () => normalizeToggles(serverFilters.toggles),
    [serverFilters.toggles],
  );
  const serverEq = useMemo(
    () => normalizeEq(serverFilters.eq),
    [serverFilters.eq],
  );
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
      if (eqDebounceTimerRef.current) clearTimeout(eqDebounceTimerRef.current);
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

  const sendEq = useCallback(
    async (bands: number[]) => {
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
    },
    [guildId, refreshVoiceContext, toast, updateDraftEq],
  );

  const handleDragStart = useCallback(() => {
    if (controlsDisabled) return;
    isDraggingRef.current = true;
  }, [controlsDisabled]);

  const handleBandChange = useCallback(
    (index: number, value: number) => {
      if (controlsDisabled) return;
      const base = draftEqRef.current ?? serverEq;
      const next = Array.from({ length: EQ_BAND_COUNT }, (_, i) =>
        i === index ? value : (base[i] ?? 0),
      );
      updateDraftEq(next);
      if (eqDebounceTimerRef.current) clearTimeout(eqDebounceTimerRef.current);
      eqDebounceTimerRef.current = setTimeout(() => {
        eqDebounceTimerRef.current = null;
        void sendEq(next);
      }, EQ_SEND_DEBOUNCE_MS);
    },
    [controlsDisabled, sendEq, serverEq, updateDraftEq],
  );

  const handleBandCommit = useCallback(
    (index: number, value: number) => {
      isDraggingRef.current = false;
      if (controlsDisabled) return;
      if (eqDebounceTimerRef.current) {
        clearTimeout(eqDebounceTimerRef.current);
        eqDebounceTimerRef.current = null;
      }
      const base = draftEqRef.current ?? serverEq;
      const next = Array.from({ length: EQ_BAND_COUNT }, (_, i) =>
        i === index ? value : (base[i] ?? 0),
      );
      updateDraftEq(next);
      void sendEq(next);
    },
    [controlsDisabled, sendEq, serverEq, updateDraftEq],
  );

  const handleToggle = async (toggleName: FilterToggle) => {
    if (controlsDisabled || commandPending) return;
    const isActive = serverToggles.includes(toggleName);
    const nextToggles = isActive
      ? serverToggles.filter((t) => t !== toggleName)
      : normalizeToggles([...serverToggles, toggleName]);

    setCommandPending(true);
    try {
      const result = await sendPlayerCommand(guildId, "filter-toggles", {
        toggles: nextToggles,
      });
      if (!result.ok) {
        toast.error(result.message ?? "필터를 변경하지 못했어요.");
        void refreshVoiceContext();
      }
    } finally {
      setCommandPending(false);
    }
  };

  const handleReset = async () => {
    if (controlsDisabled || commandPending) return;
    if (eqDebounceTimerRef.current) {
      clearTimeout(eqDebounceTimerRef.current);
      eqDebounceTimerRef.current = null;
    }
    updateDraftEq(null);
    setCommandPending(true);
    try {
      const result = await sendPlayerCommand(guildId, "filter-reset");
      if (!result.ok) {
        toast.error(result.message ?? "필터를 초기화하지 못했어요.");
        void refreshVoiceContext();
      }
    } finally {
      setCommandPending(false);
    }
  };

  const handleApplyBuiltin = async (presetId: string) => {
    if (controlsDisabled || commandPending) return;
    if (eqDebounceTimerRef.current) {
      clearTimeout(eqDebounceTimerRef.current);
      eqDebounceTimerRef.current = null;
    }
    updateDraftEq(null);
    setCommandPending(true);
    try {
      const result = await sendPlayerCommand(guildId, "filter-preset-builtin", {
        presetId,
      });
      if (!result.ok) {
        toast.error(result.message ?? "프리셋을 적용하지 못했어요.");
        void refreshVoiceContext();
      }
    } finally {
      setCommandPending(false);
    }
  };

  const handleApplyUser = async (presetId: string) => {
    if (controlsDisabled || commandPending) return;
    if (eqDebounceTimerRef.current) {
      clearTimeout(eqDebounceTimerRef.current);
      eqDebounceTimerRef.current = null;
    }
    updateDraftEq(null);
    setCommandPending(true);
    try {
      const result = await sendPlayerCommand(guildId, "filter-preset-user", {
        presetId,
      });
      if (!result.ok) {
        toast.error(result.message ?? "프리셋을 적용하지 못했어요.");
        void refreshVoiceContext();
      }
    } finally {
      setCommandPending(false);
    }
  };

  const filtersEmpty =
    draftEq === null &&
    isFilterStateEmpty({
      toggles: serverToggles,
      eq: serverEq,
      eqPreset: serverFilters.eqPreset,
    });

  return (
    <section
      aria-label="오디오 필터"
      className="flex flex-col gap-4 rounded-card bg-surface-2 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <SlidersHorizontal className="h-4 w-4 text-primary-text" aria-hidden />
          <span>오디오 필터</span>
        </div>

        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          disabled={controlsDisabled || commandPending || filtersEmpty}
          onClick={() => void handleReset()}
        >
          초기화
        </Button>
      </div>

      {controlBlocked && (
        <p role="status" className="text-xs text-muted-foreground">
          {CONTROL_BLOCKED_HINT}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="음향 효과">
        {FILTER_TOGGLES.map((toggle) => {
          const active = serverToggles.includes(toggle.name);
          return (
            <Button
              key={toggle.name}
              variant="state-toggle"
              size="sm"
              active={active}
              aria-pressed={active}
              disabled={controlsDisabled || commandPending}
              title={toggle.description}
              onClick={() => void handleToggle(toggle.name)}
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
      />

      <FilterEqSliders
        bands={displayedEq}
        disabled={controlsDisabled}
        onDragStart={handleDragStart}
        onBandChange={handleBandChange}
        onBandCommit={handleBandCommit}
      />
    </section>
  );
}
