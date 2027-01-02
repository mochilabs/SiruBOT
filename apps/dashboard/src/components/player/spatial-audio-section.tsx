"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_SPATIAL_AUDIO,
  SPATIAL_LEVELS,
  SPATIAL_SOUNDS,
  type SpatialAudioState,
} from "@sirubot/utils/audioFilters";

import { SegmentedControl } from "@/components/primitives/segmented-control";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import { SpatialGlyph } from "./spatial-glyph";

const GUESS_TIMEOUT_MS = 3000;
const LEVEL_OPTIONS = SPATIAL_LEVELS.map(({ id, label }) => ({ value: id, label }));

interface SpatialAudioSectionProps {
  spatial: SpatialAudioState | undefined;
  disabled: boolean;
  /** Resolves to false when the change was not applied. */
  onChange: (change: Partial<SpatialAudioState>) => Promise<boolean>;
}

export function SpatialAudioSection({ spatial = DEFAULT_SPATIAL_AUDIO, disabled, onChange }: SpatialAudioSectionProps) {
  const [guess, setGuess] = useState<SpatialAudioState | null>(null);
  const shown = guess ?? spatial;
  const sound = SPATIAL_SOUNDS.find(({ id }) => id === shown.sound) ?? SPATIAL_SOUNDS[0];
  const signature = `${spatial.enabled},${spatial.sound},${spatial.level}`;

  useEffect(() => {
    setGuess((prev) => (prev && `${prev.enabled},${prev.sound},${prev.level}` === signature ? null : prev));
  }, [signature]);
  useEffect(() => {
    if (!guess) return;
    const timer = setTimeout(() => setGuess(null), GUESS_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [guess]);

  const change = async (next: Partial<SpatialAudioState>) => {
    setGuess({ ...shown, ...next });
    if (!(await onChange(next))) setGuess(null);
  };

  return (
    <div role="group" aria-label="공간 음향" className="flex flex-col gap-3 border-t border-border-subtle pt-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">공간 음향</h3>
          <p className="text-xs text-muted-foreground">이어폰이나 헤드폰에서 잘 들려요. 같이 듣는 모두에게 적용돼요.</p>
        </div>
        <Switch
          checked={shown.enabled}
          disabled={disabled}
          aria-label="공간 음향"
          onChange={(enabled) => void change({ enabled })}
        />
      </div>

      <div className="grid grid-cols-4 gap-1 sm:grid-cols-7" role="group" aria-label="소리">
        {SPATIAL_SOUNDS.map(({ id, label, description }) => {
          const active = shown.enabled && shown.sound === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              title={description}
              onClick={() => void change({ enabled: true, sound: id })}
              className={cn(
                "flex min-h-[4.5rem] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-control px-1 py-2 text-xs font-semibold transition-control active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
                active ? "bg-accent text-accent-foreground" : "state-layer text-muted-foreground",
              )}
            >
              <SpatialGlyph sound={id} className="h-9 w-[3.25rem]" />
              {label}
            </button>
          );
        })}
      </div>

      <p aria-live="polite" className="text-xs text-muted-foreground">
        {shown.enabled ? `${sound.description}.` : "소리를 고르면 바로 켜져요."}
      </p>

      <div className="flex items-center gap-3">
        <span aria-hidden className="shrink-0 text-xs font-medium text-muted-foreground">
          세기
        </span>
        <SegmentedControl
          label="세기"
          size="sm"
          className="flex-1"
          value={shown.level}
          options={LEVEL_OPTIONS}
          disabled={disabled || !shown.enabled}
          onChange={(level) => void change({ enabled: true, level })}
        />
      </div>
    </div>
  );
}
