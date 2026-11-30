"use client";

import { m, useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

const SPRING_SNAPPY = { type: "spring" as const, stiffness: 320, damping: 22 };
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function CopyCheckIcon({
  copied,
  size = 16,
  className,
}: {
  copied: boolean;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();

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
        d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"
        style={{ transformOrigin: "9px 9px", transformBox: "view-box" }}
        initial={false}
        animate={copied ? { x: 4, y: 4, scale: 0.75, opacity: 0 } : { x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={reduce ? { duration: 0 } : { duration: 0.22, ease: "easeOut" }}
      />

      <m.rect
        width="14"
        height="14"
        x="8"
        y="8"
        rx="2"
        ry="2"
        style={{ transformOrigin: "15px 15px", transformBox: "view-box" }}
        initial={false}
        animate={copied ? { scale: 0.85, opacity: 0 } : { scale: 1, opacity: 1 }}
        transition={reduce ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
      />

      <m.path
        d="m5 12.5 4.5 4.5L19 7.5"
        style={{ transformOrigin: "12px 12px", transformBox: "view-box" }}
        initial={false}
        animate={
          copied
            ? { pathLength: 1, scale: 1, opacity: 1 }
            : { pathLength: 0, scale: 0.75, opacity: 0 }
        }
        transition={
          reduce
            ? { duration: 0 }
            : { duration: 0.28, delay: copied ? 0.08 : 0, ease: EASE_OUT_EXPO }
        }
      />
    </svg>
  );
}

export function RefreshSpinIcon({
  spinning = false,
  burstKey = 0,
  size = 16,
  className,
}: {
  spinning?: boolean;
  burstKey?: number;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const playingBurst = !spinning && burstKey > 0 && !reduce;

  return (
    <m.svg
      key={spinning ? "refresh-loop" : `refresh-${burstKey}`}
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
      initial={playingBurst ? { rotate: 0, scale: 1 } : false}
      animate={
        spinning && !reduce
          ? { rotate: 360 }
          : playingBurst
            ? { rotate: 360, scale: [1, 0.88, 1.08, 1] }
            : { rotate: 0, scale: 1 }
      }
      transition={
        spinning && !reduce
          ? { duration: 0.85, repeat: Infinity, ease: "linear" }
          : playingBurst
            ? { duration: 0.55, ease: EASE_OUT_EXPO }
            : { duration: 0 }
      }
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </m.svg>
  );
}

export function BookmarkPinIcon({
  saved,
  size = 16,
  className,
}: {
  saved: boolean;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();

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
        d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"
        fill={saved ? "currentColor" : "none"}
        style={{ transformOrigin: "12px 4px", transformBox: "view-box" }}
        initial={false}
        animate={
          saved && !reduce
            ? { scaleY: [1, 0.84, 1.14, 0.97, 1], y: [0, -1, 1.5, 0] }
            : { scaleY: 1, y: 0 }
        }
        transition={reduce ? { duration: 0 } : { duration: 0.44, ease: EASE_OUT_EXPO }}
      />
      <m.circle
        cx={12}
        cy={1.2}
        r={1}
        fill="currentColor"
        stroke="none"
        style={{ transformOrigin: "12px 1.2px", transformBox: "view-box" }}
        initial={false}
        animate={
          saved && !reduce
            ? { scale: [0, 1.2, 0], y: [2, -2, -3], opacity: [0, 1, 0] }
            : { scale: 0, opacity: 0 }
        }
        transition={reduce ? { duration: 0 } : { duration: 0.4, delay: 0.1 }}
      />
    </svg>
  );
}

export function LockToggleIcon({
  locked,
  size = 16,
  className,
}: {
  locked: boolean;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();

  return (
    <m.svg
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
      initial={false}
      animate={
        !reduce
          ? { y: locked ? [0, 1.5, 0] : [0, -1.5, 0], rotate: locked ? [0, -3, 0] : [0, 3, 0] }
          : { y: 0, rotate: 0 }
      }
      transition={reduce ? { duration: 0 } : { duration: 0.34, ease: EASE_OUT_EXPO }}
    >
      <m.path
        d="M7 11V7a5 5 0 0 1 10 0v4"
        style={{ transformOrigin: "17px 11px", transformBox: "view-box" }}
        initial={false}
        animate={locked ? { y: 0, rotate: 0 } : { y: -2.2, rotate: 24 }}
        transition={reduce ? { duration: 0 } : SPRING_SNAPPY}
      />
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" fill={locked ? "currentColor" : "none"} fillOpacity={locked ? 0.16 : 0} />
      <circle cx={12} cy={16.5} r={1} fill="currentColor" />
    </m.svg>
  );
}

export function BellAlertIcon({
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
        key={`bell-${burstKey}`}
        style={{ transformOrigin: "12px 3px", transformBox: "view-box" }}
        initial={playing ? { rotate: 0 } : false}
        animate={playing ? { rotate: [0, -18, 15, -10, 6, -2, 0] } : { rotate: 0 }}
        transition={{ duration: 0.65, ease: "easeInOut" }}
      >
        <path
          d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"
          fill={active ? "currentColor" : "none"}
          fillOpacity={active ? 0.16 : 0}
        />
      </m.g>
      <m.path
        key={`clapper-${burstKey}`}
        d="M10.3 21a1.94 1.94 0 0 0 3.4 0"
        initial={playing ? { x: 0 } : false}
        animate={playing ? { x: [0, 2.5, -2.5, 1.5, -1, 0] } : { x: 0 }}
        transition={{ duration: 0.65, delay: 0.04, ease: "easeInOut" }}
      />
      <m.circle
        cx={18.5}
        cy={5.5}
        r={2.2}
        fill="currentColor"
        stroke="none"
        style={{ transformOrigin: "18.5px 5.5px", transformBox: "view-box" }}
        initial={false}
        animate={{ scale: active ? 1 : 0, opacity: active ? 1 : 0 }}
        transition={reduce ? { duration: 0 } : SPRING_SNAPPY}
      />
    </svg>
  );
}

export function TrashConfirmIcon({
  armed,
  size = 16,
  className,
}: {
  armed: boolean;
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();

  return (
    <m.svg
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
      initial={false}
      animate={armed && !reduce ? { rotate: [0, -5, 5, -2, 0] } : { rotate: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.36 }}
    >
      <m.g
        style={{ transformOrigin: "4px 6px", transformBox: "view-box" }}
        initial={false}
        animate={armed ? { y: -2.2, rotate: -20 } : { y: 0, rotate: 0 }}
        transition={reduce ? { duration: 0 } : SPRING_SNAPPY}
      >
        <path d="M3 6h18" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
      </m.g>
      <path
        d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"
        fill={armed ? "currentColor" : "none"}
        fillOpacity={armed ? 0.16 : 0}
      />
      <line x1="10" x2="10" y1="11" y2="17" />
      <line x1="14" x2="14" y1="11" y2="17" />
    </m.svg>
  );
}
