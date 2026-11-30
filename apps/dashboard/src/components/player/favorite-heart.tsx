"use client";

import { useState } from "react";
import { m, type Transition, useReducedMotion } from "framer-motion";

const MORPH_DURATION = 0.95;
const MORPH_TIMES = [0, 0.13, 0.34, 0.54, 0.7, 0.88, 1];
const MORPH_EASES: Transition["ease"] = [
  [0.4, 0, 1, 1],
  [0.16, 1, 0.3, 1],
  "easeInOut",
  "easeInOut",
  [0.22, 1, 0.36, 1],
  "easeOut",
];

// Both paths share 9 clockwise cubic Bezier segments (M + 9 C + Z) so Framer Motion interpolates `d` directly.
const HEART_PATH =
  "M 12 21 C 9.5 18.5 6.8 15.8 5 14 C 3.5 12.5 2 10.8 2 8.5 C 2 7.04 2.58 5.64 3.61 4.61 C 4.64 3.58 6.04 3 7.5 3 C 9.26 3 10.5 3.5 12 5 C 13.5 3.5 14.74 3 16.5 3 C 19.54 3 22 5.46 22 8.5 C 22 10.8 20.5 12.5 19 14 C 17.2 15.8 14.5 18.5 12 21 Z";
const NOTE_PATH =
  "M 8.8 20.2 C 6.4 20.2 4.8 18.8 4.8 16.8 C 4.8 14.7 6.8 13.2 9.4 13.4 C 10.3 13.5 11 13.8 11.3 14.2 C 11.3 10.6 11.3 7.1 11.3 3.6 C 12.8 3.6 15.2 4.8 17.2 6.6 C 19 8.2 19.3 9.9 18.4 11.4 C 16.8 9.8 14.9 8.4 12.9 7.8 C 12.9 10.8 12.9 13.8 12.9 16.8 C 12.9 18.8 11.2 20.2 8.8 20.2 Z";

const BURST_ANGLES = Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2 - Math.PI / 2);
const BURST_RADIUS = 14;
const BURST_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function FavoriteHeart({
  filled,
  burstKey,
  className = "size-4",
}: {
  filled: boolean;
  burstKey: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const [track, setTrack] = useState({ burstKey, sawFilled: filled, cancelled: false });

  if (track.burstKey !== burstKey) {
    setTrack({ burstKey, sawFilled: filled, cancelled: false });
  } else if (filled && !track.sawFilled) {
    setTrack({ ...track, sawFilled: true });
  } else if (!filled && track.sawFilled && !track.cancelled) {
    setTrack({ ...track, cancelled: true });
  }

  const playing = burstKey > 0 && !reduce && !track.cancelled;
  const activeFill = filled || playing;
  const restingStroke = filled ? 1.75 : 2;

  return (
    <span className={`relative grid ${className} place-items-center`}>
      <m.svg
        key={`morph-${burstKey}`}
        className="size-full overflow-visible"
        width={16}
        height={16}
        viewBox="0 0 24 24"
        aria-hidden="true"
        initial={{ scale: 1, rotate: 0, y: 0 }}
        animate={
          playing
            ? {
                scale: [1, 0.74, 1.18, 0.96, 1.04, 1.09, 1],
                rotate: [0, -8, 10, -7, 3, -3, 0],
                y: [0, 1, -2, 0.5, -0.5, -0.5, 0],
              }
            : { scale: 1, rotate: 0, y: 0 }
        }
        transition={
          playing
            ? { duration: MORPH_DURATION, times: MORPH_TIMES, ease: MORPH_EASES }
            : { duration: 0.15 }
        }
      >
        <m.path
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={activeFill ? "currentColor" : "none"}
          initial={{ d: HEART_PATH, strokeWidth: restingStroke }}
          animate={
            playing
              ? {
                  d: [HEART_PATH, HEART_PATH, NOTE_PATH, NOTE_PATH, NOTE_PATH, HEART_PATH, HEART_PATH],
                  strokeWidth: [1.75, 1.75, 1.4, 1.4, 1.4, 1.75, 1.75],
                }
              : { d: HEART_PATH, strokeWidth: restingStroke }
          }
          transition={
            playing
              ? { duration: MORPH_DURATION, times: MORPH_TIMES, ease: MORPH_EASES }
              : { duration: 0.15 }
          }
        />
      </m.svg>

      {playing
        ? BURST_ANGLES.map((angle) => (
            <m.span
              key={`dot-${burstKey}-${angle}`}
              className="pointer-events-none absolute size-[2.5px] rounded-full bg-current"
              initial={{ x: 0, y: 0, scale: 0.5, opacity: 0 }}
              animate={{
                x: Math.cos(angle) * BURST_RADIUS,
                y: Math.sin(angle) * BURST_RADIUS,
                scale: [0.6, 1, 0],
                opacity: [0, 1, 0],
              }}
              transition={{ duration: 0.38, delay: 0.15, ease: BURST_EASE }}
            />
          ))
        : null}
    </span>
  );
}
