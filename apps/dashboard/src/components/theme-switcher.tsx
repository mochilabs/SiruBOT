"use client";

import { useId, useState } from "react";
import { m, type Transition, useReducedMotion } from "framer-motion";

import { M3_EASE, M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

const RAY_ANGLES = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
const RAY_INNER = 7.2;
const RAY_OUTER = 9.7;

const MOON_RISE_EASE: Transition["ease"] = [[0.16, 1, 0.3, 1], "easeOut"];
const SUN_SPIN_EASE: Transition["ease"] = [[0.16, 1, 0.3, 1], "easeOut"];
const MASK_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function ThemeSwitcher({
  theme,
  size = 16,
  className,
}: {
  theme: "light" | "dark";
  size?: number;
  className?: string;
}) {
  const maskId = useId();
  const reduce = useReducedMotion();
  const [prevTheme, setPrevTheme] = useState(theme);
  const [hasToggled, setHasToggled] = useState(false);

  if (prevTheme !== theme) {
    setPrevTheme(theme);
    if (!hasToggled) setHasToggled(true);
  }

  const isDark = theme === "dark";
  const animateMotion = hasToggled && !reduce;

  return (
    <span
      className={cn("relative grid place-items-center", size === 16 && "size-4", className)}
      style={size === 16 ? undefined : { width: size, height: size }}
    >
      <svg
        className={cn("overflow-visible", size === 16 && "size-4")}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="-4" y="-4" width="32" height="32">
            <rect x="-4" y="-4" width="32" height="32" fill="white" />
            <m.circle
              fill="black"
              initial={false}
              animate={isDark ? { cx: 14.8, cy: 9.2, r: 7.4 } : { cx: 23, cy: 1, r: 6 }}
              transition={reduce ? { duration: 0 } : { duration: 0.48, ease: MASK_EASE }}
            />
          </mask>
        </defs>

        <m.g
          style={{ transformOrigin: "12px 12px", transformBox: "view-box" }}
          initial={false}
          animate={
            isDark
              ? { rotate: 45, scale: 0.3, opacity: 0 }
              : {
                  rotate: animateMotion ? [-135, 14, 0] : 0,
                  scale: animateMotion ? [0.3, 1.1, 1] : 1,
                  opacity: 1,
                }
          }
          transition={
            reduce
              ? { duration: 0 }
              : isDark
                ? { duration: 0.2, ease: M3_EASE.effectsFast }
                : { duration: 0.62, times: [0, 0.7, 1], ease: SUN_SPIN_EASE }
          }
        >
          {RAY_ANGLES.map((angle) => (
            <line
              key={angle}
              x1={12 + Math.cos(angle) * RAY_INNER}
              y1={12 + Math.sin(angle) * RAY_INNER}
              x2={12 + Math.cos(angle) * RAY_OUTER}
              y2={12 + Math.sin(angle) * RAY_OUTER}
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            />
          ))}
        </m.g>

        <m.g
          style={{ transformOrigin: "12px 12px", transformBox: "view-box" }}
          initial={false}
          animate={
            isDark
              ? {
                  y: animateMotion ? [5, -1.5, 0] : 0,
                  rotate: animateMotion ? [18, -5, 0] : 0,
                }
              : { y: 0, rotate: 0 }
          }
          transition={
            reduce
              ? { duration: 0 }
              : isDark
                ? { duration: 0.64, times: [0, 0.58, 1], ease: MOON_RISE_EASE }
                : { duration: 0.3, ease: M3_EASE.effectsDefault }
          }
        >
          <m.circle
            cx={12}
            cy={12}
            fill="currentColor"
            mask={`url(#${maskId})`}
            initial={false}
            animate={{ r: isDark ? 8.2 : 4.3 }}
            transition={
              reduce ? { duration: 0 } : M3_SPRING.expressive.defaultSpatial
            }
          />
        </m.g>

        <m.circle
          cx={17.8}
          cy={5.2}
          r={1.05}
          fill="currentColor"
          style={{ transformOrigin: "17.8px 5.2px", transformBox: "view-box" }}
          initial={false}
          animate={
            isDark
              ? {
                  scale: animateMotion ? [0, 1.35, 1] : 1,
                  y: animateMotion ? [3, -0.5, 0] : 0,
                  opacity: 1,
                }
              : { scale: 0, y: 2, opacity: 0 }
          }
          transition={
            reduce
              ? { duration: 0 }
              : isDark
                ? { duration: 0.42, delay: 0.16, times: [0, 0.6, 1], ease: M3_EASE.effectsDefault }
                : { duration: 0.14 }
          }
        />

        <m.circle
          cx={20.4}
          cy={8.8}
          r={0.75}
          fill="currentColor"
          style={{ transformOrigin: "20.4px 8.8px", transformBox: "view-box" }}
          initial={false}
          animate={
            isDark
              ? {
                  scale: animateMotion ? [0, 1.35, 1] : 1,
                  y: animateMotion ? [3, -0.5, 0] : 0,
                  opacity: 1,
                }
              : { scale: 0, y: 2, opacity: 0 }
          }
          transition={
            reduce
              ? { duration: 0 }
              : isDark
                ? { duration: 0.42, delay: 0.24, times: [0, 0.6, 1], ease: M3_EASE.effectsDefault }
                : { duration: 0.14 }
          }
        />
      </svg>
    </span>
  );
}
