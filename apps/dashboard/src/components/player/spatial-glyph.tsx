import type { SpatialSoundId } from "@sirubot/utils/audioFilters";

interface SoundShape {
  /** How far the waves reach from the listener; 1 is the natural sound. */
  spread: number;
  /** Walls around the listener, for sounds with room reverb. */
  walls?: "soft" | "hard";
  /** Waves above the listener, for sounds that add height. */
  above?: boolean;
}

const SOUND_SHAPES: Record<SpatialSoundId, SoundShape> = {
  natural: { spread: 1 },
  vivid: { spread: 1.15 },
  aura: { spread: 1, above: true },
  lounge: { spread: 0.92, walls: "soft" },
  room: { spread: 1, walls: "hard" },
  direct: { spread: 0.92 },
  compact: { spread: 0.84 },
};

const GLYPH_WAVES = (spread: number) => {
  const reach = 8 + (spread - 0.84) * 12;
  return [0, 4.5].map(
    (offset) =>
      `M${20 - reach - offset} ${14 - reach * 0.55}q${-3.2} ${reach * 0.55} 0 ${reach * 1.1}M${20 + reach + offset} ${14 - reach * 0.55}q3.2 ${reach * 0.55} 0 ${reach * 1.1}`,
  );
};

/** A listener between sound waves; the reach and the walls show how each sound differs. */
export function SpatialGlyph({ sound, className }: { sound: SpatialSoundId; className?: string }) {
  const { spread, walls, above } = SOUND_SHAPES[sound];
  return (
    <svg viewBox="0 0 40 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className={className}>
      {walls && <rect x="1.5" y="1.5" width="37" height="25" rx={walls === "soft" ? 8 : 3} strokeWidth="1.5" strokeDasharray={walls === "soft" ? "1 3.5" : undefined} />}
      {GLYPH_WAVES(spread).map((d) => (
        <path key={d} d={d} />
      ))}
      {above && <path d="M15.5 6.5q4.5-3.2 9 0M13.5 2.8q6.5-3.6 13 0" />}
      <circle cx="20" cy="14" r="4.5" fill="currentColor" stroke="none" />
    </svg>
  );
}
