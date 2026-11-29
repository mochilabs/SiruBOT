"use client";

import {
  EQ_BAND_FREQUENCIES_HZ,
  EQ_DB_MAX,
  EQ_DB_MIN,
  EQ_DB_STEP,
} from "@sirubot/utils/audioFilters";

import { Slider } from "@/components/ui/slider";

export function formatBandHz(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k Hz` : `${hz} Hz`;
}

export function formatEqDb(db: number): string {
  if (db === 0) return "0 dB";
  return db > 0 ? `+${db.toFixed(1)} dB` : `${db.toFixed(1)} dB`;
}

interface FilterEqSlidersProps {
  bands: readonly number[];
  disabled?: boolean;
  onDragStart?: () => void;
  onBandChange: (index: number, value: number) => void;
  onBandCommit: (index: number, value: number) => void;
}

export function FilterEqSliders({
  bands,
  disabled = false,
  onDragStart,
  onBandChange,
  onBandCommit,
}: FilterEqSlidersProps) {
  return (
    <div
      className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2"
      onPointerDownCapture={onDragStart}
    >
      {EQ_BAND_FREQUENCIES_HZ.map((hz, index) => (
        <Slider
          key={hz}
          label={formatBandHz(hz)}
          value={bands[index] ?? 0}
          min={EQ_DB_MIN}
          max={EQ_DB_MAX}
          step={EQ_DB_STEP}
          showValue
          formatValue={formatEqDb}
          disabled={disabled}
          onChange={(value) => onBandChange(index, value)}
          onCommit={(value) => onBandCommit(index, value)}
        />
      ))}
    </div>
  );
}
