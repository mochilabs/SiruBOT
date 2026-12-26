"use client";

import { AnimatePresence, m, useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

import { M3_SPRING } from "./tokens";

/** One truncated line whose text rolls up and out, the same motion as the home hero's word rotator. */
export function TextSwap({ text, className }: { text: string; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span className={cn("relative block min-w-0 overflow-hidden pb-[0.12em] -mb-[0.12em]", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="invisible block truncate">{text}</span>
      <AnimatePresence initial={false}>
        <m.span
          key={text}
          aria-hidden
          className="absolute inset-0 block truncate"
          initial={reduce ? false : { y: "110%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { y: "-110%", opacity: 0 }}
          transition={
            reduce
              ? { duration: 0 }
              : {
                  y: M3_SPRING.expressive.defaultSpatial,
                  opacity: M3_SPRING.expressive.defaultEffects,
                }
          }
        >
          {text}
        </m.span>
      </AnimatePresence>
    </span>
  );
}
