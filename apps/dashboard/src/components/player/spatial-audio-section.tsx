"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_SPATIAL_AUDIO,
  SPATIAL_LEVELS,
  SPATIAL_SOUNDS,
  type SpatialAudioState,
} from "@sirubot/utils/audioFilters";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

const GUESS_TIMEOUT_MS = 3000;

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
          <p className="text-xs text-muted-foreground">
            {shown.enabled ? `${sound.description}.` : "켜면 음악이 머리 주위로 넓게 퍼져 들려요."}
          </p>
        </div>
        <Switch
          checked={shown.enabled}
          disabled={disabled}
          aria-label="공간 음향"
          onChange={(enabled) => void change({ enabled })}
        />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="소리">
        {SPATIAL_SOUNDS.map(({ id, label, description }) => {
          const active = shown.enabled && shown.sound === id;
          return (
            <Button
              key={id}
              variant={active ? "state-toggle" : "secondary"}
              size="sm"
              active={active}
              aria-pressed={active}
              disabled={disabled}
              title={description}
              onClick={() => void change({ enabled: true, sound: id })}
            >
              {label}
            </Button>
          );
        })}
      </div>
      <div className="flex items-center gap-2" role="group" aria-label="세기">
        <span className="mr-1 text-xs font-medium text-muted-foreground">세기</span>
        {SPATIAL_LEVELS.map(({ id, label }) => {
          const active = shown.enabled && shown.level === id;
          return (
            <Button
              key={id}
              variant={active ? "state-toggle" : "secondary"}
              size="sm"
              active={active}
              aria-pressed={active}
              disabled={disabled}
              onClick={() => void change({ enabled: true, level: id })}
            >
              {label}
            </Button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">같이 듣는 모두에게 적용돼요. 이어폰이나 헤드폰에서 잘 들려요.</p>
    </div>
  );
}
