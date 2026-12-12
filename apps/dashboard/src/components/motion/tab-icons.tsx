"use client";

import type { ReactNode } from "react";
import { m, useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

import { useActivationCount } from "./activation";
import { EASE_OUT_EXPO, SPRING_SNAPPY } from "./tokens";

export interface TabIconProps {
  active: boolean;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

function useTabIcon(active: boolean) {
  const reduce = useReducedMotion();
  const count = useActivationCount(active);
  return { count, play: count > 0 && !reduce };
}

function TabSvg({
  size = 16,
  className,
  strokeWidth,
  active,
  children,
}: Omit<TabIconProps, "strokeWidth"> & { strokeWidth?: number; children: ReactNode }) {
  return (
    <svg
      className={cn("overflow-visible", size === 16 && "size-4", className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? (active ? 2.4 : 2)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function ActivityPulseIcon({ active, ...rest }: TabIconProps) {
  const { count, play } = useTabIcon(active);

  return (
    <TabSvg active={active} {...rest}>
      <m.path
        key={count}
        d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"
        initial={play ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={play ? { duration: 0.4, ease: EASE_OUT_EXPO } : { duration: 0 }}
      />
    </TabSvg>
  );
}

const CHART_BARS = [
  { d: "M8 17v-3", x: 8 },
  { d: "M13 17V5", x: 13 },
  { d: "M18 17V9", x: 18 },
];

export function ChartBarsIcon({ active, ...rest }: TabIconProps) {
  const { count, play } = useTabIcon(active);

  return (
    <TabSvg active={active} {...rest}>
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      {CHART_BARS.map((bar, i) => (
        <m.path
          key={`${bar.x}-${count}`}
          d={bar.d}
          style={{ transformOrigin: `${bar.x}px 17px`, transformBox: "view-box" }}
          initial={play ? { scaleY: 0 } : false}
          animate={{ scaleY: 1 }}
          transition={play ? { ...SPRING_SNAPPY, delay: i * 0.04 } : { duration: 0 }}
        />
      ))}
    </TabSvg>
  );
}

export function UserNodIcon({ active, ...rest }: TabIconProps) {
  const { count, play } = useTabIcon(active);
  const reduce = useReducedMotion();

  return (
    <TabSvg active={active} {...rest}>
      <m.circle
        key={count}
        cx={12}
        cy={7}
        r={4}
        initial={false}
        animate={play ? { y: [0, -2.5, 0] } : { y: 0 }}
        transition={play ? { duration: 0.34, ease: EASE_OUT_EXPO } : { duration: 0 }}
      />
      <m.path
        d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"
        fill="currentColor"
        initial={false}
        animate={{ fillOpacity: active ? 0.16 : 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.2 }}
      />
    </TabSvg>
  );
}

const LIST_LINES = ["M16 5H3", "M11 12H3", "M11 19H3"];

export function ListMusicIcon({ active, ...rest }: TabIconProps) {
  const { count, play } = useTabIcon(active);

  return (
    <TabSvg active={active} {...rest}>
      {LIST_LINES.map((d, i) => (
        <m.path
          key={`${d}-${count}`}
          d={d}
          initial={play ? { x: -5, opacity: 0 } : false}
          animate={{ x: 0, opacity: 1 }}
          transition={play ? { ...SPRING_SNAPPY, delay: i * 0.05 } : { duration: 0 }}
        />
      ))}
      <m.g
        key={`note-${count}`}
        style={{ transformOrigin: "18px 16px", transformBox: "view-box" }}
        initial={false}
        animate={play ? { y: [0, -3, 0], scale: [1, 1.12, 1] } : { y: 0, scale: 1 }}
        transition={play ? { duration: 0.42, delay: 0.1, ease: EASE_OUT_EXPO } : { duration: 0 }}
      >
        <path d="M21 16V5" />
        <circle cx={18} cy={16} r={3} />
      </m.g>
    </TabSvg>
  );
}

const GRID_TILES = [
  { x: 3, y: 3, order: 0 },
  { x: 14, y: 3, order: 1 },
  { x: 3, y: 14, order: 1 },
  { x: 14, y: 14, order: 2 },
];

export function GridTilesIcon({ active, ...rest }: TabIconProps) {
  const { count, play } = useTabIcon(active);

  return (
    <TabSvg active={active} {...rest}>
      {GRID_TILES.map((tile) => (
        <m.rect
          key={`${tile.x}-${tile.y}-${count}`}
          x={tile.x}
          y={tile.y}
          width={7}
          height={7}
          rx={1}
          style={{ transformOrigin: `${tile.x + 3.5}px ${tile.y + 3.5}px`, transformBox: "view-box" }}
          initial={play ? { scale: 0.6, opacity: 0.4 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={play ? { ...SPRING_SNAPPY, delay: tile.order * 0.05 } : { duration: 0 }}
        />
      ))}
    </TabSvg>
  );
}
