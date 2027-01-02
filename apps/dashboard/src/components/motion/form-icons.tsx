"use client";

import { m, useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

import { useActivationCount } from "./activation";
import { EASE_OUT_EXPO, M3_EASE, SPRING_SNAPPY } from "./tokens";

interface IconProps {
  size?: number;
  className?: string;
}

const NO_TRANSITION = { duration: 0 };

function IconSvg({
  size = 16,
  className,
  children,
}: IconProps & { children: React.ReactNode }) {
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
      {children}
    </svg>
  );
}

// Exit accelerating, jump across while clipped out of view, then settle back in.
const FLY_THROUGH = {
  duration: 0.5,
  times: [0, 0.38, 0.38, 1],
  ease: ["easeIn", "linear", EASE_OUT_EXPO],
};

const centered = (x: number, y: number) => ({ transformOrigin: `${x}px ${y}px`, transformBox: "view-box" as const });

export type SubmitIconState = "idle" | "loading" | "success" | "error";

export function SubmitStateIcon({ state, size, className }: IconProps & { state: SubmitIconState }) {
  const reduce = useReducedMotion();
  const loading = state === "loading";

  return (
    <IconSvg size={size} className={className}>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={state === "idle" ? { scale: 1, opacity: 1 } : { scale: 0.6, opacity: 0 }}
        transition={reduce ? NO_TRANSITION : { duration: 0.16, ease: M3_EASE.effectsFast }}
      >
        <path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
        <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" />
        <path d="M7 3v4a1 1 0 0 0 1 1h7" />
      </m.g>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={loading && !reduce ? { rotate: 360, opacity: 1 } : { rotate: 0, opacity: loading ? 1 : 0 }}
        transition={
          reduce
            ? NO_TRANSITION
            : loading
              ? { rotate: { duration: 0.8, repeat: Infinity, ease: "linear" }, opacity: { duration: 0.12 } }
              : { duration: 0.12 }
        }
      >
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </m.g>
      <m.path
        d="M20 6 9 17l-5-5"
        initial={false}
        animate={state === "success" ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
        transition={reduce ? NO_TRANSITION : { duration: 0.32, ease: EASE_OUT_EXPO }}
      />
      <m.g
        initial={false}
        animate={
          state === "error" ? (reduce ? { x: 0, opacity: 1 } : { x: [0, -2.5, 2.5, -1.5, 1.5, 0], opacity: 1 }) : { x: 0, opacity: 0 }
        }
        transition={reduce ? NO_TRANSITION : { duration: 0.36, ease: M3_EASE.effectsDefault }}
      >
        <m.path
          d="M18 6 6 18"
          initial={false}
          animate={{ pathLength: state === "error" ? 1 : 0 }}
          transition={reduce ? NO_TRANSITION : { duration: 0.2, ease: EASE_OUT_EXPO }}
        />
        <m.path
          d="m6 6 12 12"
          initial={false}
          animate={{ pathLength: state === "error" ? 1 : 0 }}
          transition={reduce ? NO_TRANSITION : { duration: 0.2, delay: 0.06, ease: EASE_OUT_EXPO }}
        />
      </m.g>
    </IconSvg>
  );
}

export function UploadProgressIcon({ uploading, done = false, size, className }: IconProps & { uploading: boolean; done?: boolean }) {
  const reduce = useReducedMotion();
  const lifting = uploading && !done && !reduce;

  return (
    <IconSvg size={size} className={className}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <m.g
        initial={false}
        animate={
          done
            ? { y: 4, opacity: 0 }
            : lifting
              ? { y: [0, -3.5, 0], opacity: 1 }
              : { y: 0, opacity: 1 }
        }
        transition={
          reduce
            ? NO_TRANSITION
            : lifting
              ? { duration: 0.9, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.2, ease: M3_EASE.effectsDefault }
        }
      >
        <path d="m17 8-5-5-5 5" />
        <path d="M12 3v12" />
      </m.g>
      <m.path
        d="M20 6 9 17l-5-5"
        initial={false}
        animate={done ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
        transition={reduce ? NO_TRANSITION : { duration: 0.32, delay: done ? 0.1 : 0, ease: EASE_OUT_EXPO }}
      />
    </IconSvg>
  );
}

export function AddCheckIcon({ added, size, className }: IconProps & { added: boolean }) {
  const reduce = useReducedMotion();

  return (
    <IconSvg size={size} className={className}>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={added ? { rotate: 90, scale: 0.4, opacity: 0 } : { rotate: 0, scale: 1, opacity: 1 }}
        transition={reduce ? NO_TRANSITION : SPRING_SNAPPY}
      >
        <path d="M5 12h14" />
        <path d="M12 5v14" />
      </m.g>
      <m.path
        d="M20 6 9 17l-5-5"
        initial={false}
        animate={added ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
        transition={reduce ? NO_TRANSITION : { duration: 0.3, delay: added ? 0.08 : 0, ease: EASE_OUT_EXPO }}
      />
    </IconSvg>
  );
}

export function PowerToggleIcon({ on, size, className }: IconProps & { on: boolean }) {
  const reduce = useReducedMotion();
  const count = useActivationCount(on);
  const play = count > 0 && !reduce;

  return (
    <IconSvg size={size} className={className}>
      <m.path
        key={count}
        d="M18.4 6.6a9 9 0 1 1-12.77.04"
        initial={play ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={play ? { duration: 0.5, ease: EASE_OUT_EXPO } : NO_TRANSITION}
      />
      <m.path
        d="M12 2v10"
        initial={false}
        animate={on ? { y: 0, opacity: 1 } : { y: 2, opacity: 0.6 }}
        transition={reduce ? NO_TRANSITION : SPRING_SNAPPY}
      />
    </IconSvg>
  );
}

const EYE_OFF_PARTS = [
  "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
  "M14.084 14.158a3 3 0 0 1-4.242-4.242",
  "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
];

export function EyeToggleIcon({ visible, size, className }: IconProps & { visible: boolean }) {
  const reduce = useReducedMotion();
  const transition = reduce ? NO_TRANSITION : SPRING_SNAPPY;

  const fade = reduce ? NO_TRANSITION : { duration: 0.16, ease: M3_EASE.effectsFast };

  return (
    <IconSvg size={size} className={className}>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={visible ? { scaleY: 1, opacity: 1 } : { scaleY: 0.4, opacity: 0 }}
        transition={transition}
      >
        <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
        <circle cx={12} cy={12} r={3} />
      </m.g>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={visible ? { scaleY: 0.4, opacity: 0 } : { scaleY: 1, opacity: 1 }}
        transition={transition}
      >
        {EYE_OFF_PARTS.map((d) => (
          <m.path key={d} d={d} initial={false} animate={{ opacity: visible ? 0 : 1 }} transition={fade} />
        ))}
      </m.g>
      <m.path
        d="m2 2 20 20"
        initial={false}
        animate={{ pathLength: visible ? 0 : 1, opacity: visible ? 0 : 1 }}
        transition={reduce ? NO_TRANSITION : { duration: 0.28, delay: visible ? 0 : 0.06, ease: EASE_OUT_EXPO }}
      />
    </IconSvg>
  );
}

export function SearchClearIcon({ hasQuery, size, className }: IconProps & { hasQuery: boolean }) {
  const reduce = useReducedMotion();
  const transition = reduce ? NO_TRANSITION : SPRING_SNAPPY;

  return (
    <IconSvg size={size} className={className}>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={hasQuery ? { rotate: 90, scale: 0.4, opacity: 0 } : { rotate: 0, scale: 1, opacity: 1 }}
        transition={transition}
      >
        <circle cx={11} cy={11} r={8} />
        <path d="m21 21-4.34-4.34" />
      </m.g>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={hasQuery ? { rotate: 0, scale: 1, opacity: 1 } : { rotate: -90, scale: 0.4, opacity: 0 }}
        transition={transition}
      >
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </m.g>
    </IconSvg>
  );
}

export function ExpandChevron({ open, size, className }: IconProps & { open: boolean }) {
  const reduce = useReducedMotion();

  return (
    <IconSvg size={size} className={className}>
      <m.g
        style={centered(12, 12)}
        initial={false}
        animate={{ rotate: open ? 180 : 0 }}
        transition={reduce ? NO_TRANSITION : { duration: 0.28, ease: EASE_OUT_EXPO }}
      >
        <path d="m6 9 6 6 6-6" />
      </m.g>
    </IconSvg>
  );
}

export function SendFlyIcon({ burstKey = 0, size, className }: IconProps & { burstKey?: number }) {
  const reduce = useReducedMotion();
  const playing = burstKey > 0 && !reduce;

  return (
    <IconSvg size={size} className={cn("overflow-hidden", className)}>
      <m.g
        key={`send-${burstKey}`}
        initial={playing ? { x: 0, y: 0 } : false}
        animate={playing ? { x: [0, 24, -24, 0], y: [0, -24, 24, 0] } : { x: 0, y: 0 }}
        transition={playing ? FLY_THROUGH : NO_TRANSITION}
      >
        <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
        <path d="m21.854 2.147-10.94 10.939" />
      </m.g>
    </IconSvg>
  );
}

const RADIO_WAVES = [
  { d: "M16.247 7.761a6 6 0 0 1 0 8.478", ring: 0 },
  { d: "M7.753 16.239a6 6 0 0 1 0-8.478", ring: 0 },
  { d: "M19.075 4.933a10 10 0 0 1 0 14.134", ring: 1 },
  { d: "M4.925 19.067a10 10 0 0 1 0-14.134", ring: 1 },
];

export function LiveDotIcon({ live = true, size, className }: IconProps & { live?: boolean }) {
  const reduce = useReducedMotion();
  const pulsing = live && !reduce;

  return (
    <IconSvg size={size} className={className}>
      {RADIO_WAVES.map((wave) => (
        <m.path
          key={`${wave.d}-${pulsing}`}
          d={wave.d}
          initial={false}
          animate={pulsing ? { opacity: [1, 0.25, 1] } : { opacity: live ? 1 : 0.4 }}
          transition={
            pulsing
              ? { duration: 1.6, delay: wave.ring * 0.25, repeat: Infinity, ease: "easeInOut" }
              : NO_TRANSITION
          }
        />
      ))}
      <circle cx={12} cy={12} r={2} fill={live ? "currentColor" : "none"} />
    </IconSvg>
  );
}

export function ScrollTopArrow({ burstKey = 0, size, className }: IconProps & { burstKey?: number }) {
  const reduce = useReducedMotion();
  const playing = burstKey > 0 && !reduce;

  return (
    <IconSvg size={size} className={cn("overflow-hidden", className)}>
      <m.g
        key={`arrow-${burstKey}`}
        initial={playing ? { y: 0 } : false}
        animate={playing ? { y: [0, -24, 24, 0] } : { y: 0 }}
        transition={playing ? FLY_THROUGH : NO_TRANSITION}
      >
        <path d="m5 12 7-7 7 7" />
        <path d="M12 19V5" />
      </m.g>
    </IconSvg>
  );
}
