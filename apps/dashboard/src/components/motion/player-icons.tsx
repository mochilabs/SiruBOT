"use client";

import { m, useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

import { EASE_OUT_EXPO, M3_EASE, SPRING_SNAPPY_SOFT } from "./tokens";

const PLAY_LEFT = "M 6 4 L 13 8 L 13 16 L 6 20 Z";
const PLAY_RIGHT = "M 13 8 L 20 12 L 20 12 L 13 16 Z";
const PAUSE_LEFT = "M 6 4 L 10 4 L 10 20 L 6 20 Z";
const PAUSE_RIGHT = "M 14 4 L 18 4 L 18 20 L 14 20 Z";

export function PlayPauseIcon({
  playing,
  size = 16,
  className,
}: {
  playing: boolean;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : SPRING_SNAPPY_SOFT;

  return (
    <m.svg
      className={cn("overflow-visible", size === 16 && "size-4", className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinejoin="round"
      aria-hidden="true"
      initial={false}
      animate={{ scale: playing ? 1 : [1, 0.88, 1] }}
      transition={reduce ? { duration: 0 } : { duration: 0.24 }}
    >
      <m.path
        initial={false}
        animate={{ d: playing ? PAUSE_LEFT : PLAY_LEFT }}
        transition={transition}
      />
      <m.path
        initial={false}
        animate={{ d: playing ? PAUSE_RIGHT : PLAY_RIGHT }}
        transition={transition}
      />
    </m.svg>
  );
}

export type RepeatIconMode = "off" | "queue" | "track";

export function RepeatModeIcon({
  mode,
  size = 16,
  className,
}: {
  mode: RepeatIconMode;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const isOff = mode === "off";
  const isTrack = mode === "track";
  const rotation = mode === "off" ? 0 : mode === "queue" ? 180 : 360;

  return (
    <svg
      className={cn("overflow-visible", size === 16 && "size-4", className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <m.g
        style={{ transformOrigin: "12px 12px", transformBox: "view-box" }}
        initial={false}
        animate={{ rotate: rotation, opacity: isOff ? 0.65 : 1 }}
        transition={reduce ? { duration: 0 } : { duration: 0.44, ease: EASE_OUT_EXPO }}
      >
        <path d="m17 2 4 4-4 4" />
        <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
        <path d="m7 22-4-4 4-4" />
        <path d="M21 13v1a4 4 0 0 1-4 4H3" />
      </m.g>

      <m.path
        d="M4 4 20 20"
        initial={false}
        animate={{ pathLength: isOff ? 1 : 0, opacity: isOff ? 0.9 : 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.25, ease: M3_EASE.effectsDefault }}
      />

      <m.g
        style={{ transformOrigin: "12px 12px", transformBox: "view-box" }}
        initial={false}
        animate={{ scale: isTrack ? 1 : 0, opacity: isTrack ? 1 : 0 }}
        transition={reduce ? { duration: 0 } : SPRING_SNAPPY_SOFT}
      >
        <path d="M11 10.5 12.2 9.5V14.5" strokeWidth={2} />
      </m.g>
    </svg>
  );
}

export function ShuffleIcon({
  active = false,
  burstKey = 0,
  size = 16,
  className,
}: {
  active?: boolean;
  burstKey?: number;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const playing = burstKey > 0 && !reduce;

  return (
    <span className={cn("relative grid place-items-center", size === 16 && "size-4", className)}>
      <svg
        className={cn("overflow-visible", size === 16 && "size-4")}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <m.g
          key={`shuffle-a-${burstKey}`}
          initial={playing ? { y: 0, x: 0 } : false}
          animate={playing ? { y: [0, 3, -1, 0], x: [0, 1.5, 0] } : { y: 0, x: 0 }}
          transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
        >
          <path d="m18 14 4 4-4 4" />
          <path d="M2 6h2.7a4 4 0 0 1 3.2 1.6l6.2 8.8A4 4 0 0 0 17.3 18H22" />
        </m.g>
        <m.g
          key={`shuffle-b-${burstKey}`}
          initial={playing ? { y: 0, x: 0 } : false}
          animate={playing ? { y: [0, -3, 1, 0], x: [0, 1.5, 0] } : { y: 0, x: 0 }}
          transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
        >
          <path d="m18 2 4 4-4 4" />
          <path d="M2 18h2.7a4 4 0 0 0 3.2-1.6l6.2-8.8A4 4 0 0 1 17.3 6H22" />
        </m.g>
        <m.circle
          cx={12}
          cy={21.5}
          r={1.1}
          fill="currentColor"
          stroke="none"
          style={{ transformOrigin: "12px 21.5px", transformBox: "view-box" }}
          initial={false}
          animate={{ scale: active ? 1 : 0, opacity: active ? 1 : 0 }}
          transition={reduce ? { duration: 0 } : SPRING_SNAPPY_SOFT}
        />
      </svg>
    </span>
  );
}

export type VolumeIconLevel = "high" | "low" | "muted";

export function VolumeMuteIcon({
  level,
  size = 16,
  className,
}: {
  level: VolumeIconLevel;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const isMuted = level === "muted";
  const isHigh = level === "high";

  return (
    <svg
      className={cn("overflow-visible", size === 16 && "size-4", className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <m.path
        d="M11 5 6 9H2v6h4l5 4V5Z"
        style={{ transformOrigin: "6px 12px", transformBox: "view-box" }}
        initial={false}
        animate={{ scale: isMuted ? 0.92 : 1, x: isMuted ? -0.5 : 0 }}
        transition={reduce ? { duration: 0 } : SPRING_SNAPPY_SOFT}
      />

      <m.path
        d="M15.54 8.46a5 5 0 0 1 0 7.07"
        initial={false}
        animate={{
          pathLength: isMuted ? 0 : 1,
          opacity: isMuted ? 0 : 1,
          x: isMuted ? -2 : 0,
        }}
        transition={
          reduce ? { duration: 0 } : { duration: 0.24, delay: isMuted ? 0 : 0.05, ease: M3_EASE.effectsDefault }
        }
      />

      <m.path
        d="M19.07 4.93a10 10 0 0 1 0 14.14"
        initial={false}
        animate={{
          pathLength: isHigh ? 1 : 0,
          opacity: isHigh ? 1 : 0,
          x: isHigh ? 0 : -2,
        }}
        transition={
          reduce ? { duration: 0 } : { duration: 0.26, delay: isHigh ? 0.1 : 0, ease: M3_EASE.effectsDefault }
        }
      />

      <m.path
        d="m16 9 5 6"
        initial={false}
        animate={{ pathLength: isMuted ? 1 : 0, opacity: isMuted ? 1 : 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.2, delay: isMuted ? 0.06 : 0 }}
      />
      <m.path
        d="m21 9-5 6"
        initial={false}
        animate={{ pathLength: isMuted ? 1 : 0, opacity: isMuted ? 1 : 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.2, delay: isMuted ? 0.12 : 0 }}
      />
    </svg>
  );
}

const SKIP_SHAPES = {
  next: {
    triangle: "M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z",
    bar: "M21 4v16",
    barX: 21,
  },
  prev: {
    triangle: "M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z",
    bar: "M3 20V4",
    barX: 3,
  },
} as const;

export function SkipDirectionIcon({
  direction,
  burstKey = 0,
  size = 16,
  className,
}: {
  direction: "next" | "prev";
  burstKey?: number;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const playing = burstKey > 0 && !reduce;
  const sign = direction === "next" ? 1 : -1;
  const skip = SKIP_SHAPES[direction];

  return (
    <svg
      className={cn("overflow-visible", size === 16 && "size-4", className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <m.path
        key={`tri-${burstKey}`}
        d={skip.triangle}
        initial={playing ? { x: 0 } : false}
        animate={playing ? { x: [0, sign * 3, sign * -0.5, 0] } : { x: 0 }}
        transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
      />
      <m.path
        key={`bar-${burstKey}`}
        d={skip.bar}
        style={{ transformOrigin: `${skip.barX}px 12px`, transformBox: "view-box" }}
        initial={playing ? { scaleY: 1 } : false}
        animate={playing ? { scaleY: [1, 0.72, 1.08, 1] } : { scaleY: 1 }}
        transition={{ duration: 0.34, delay: 0.04, ease: EASE_OUT_EXPO }}
      />
    </svg>
  );
}
