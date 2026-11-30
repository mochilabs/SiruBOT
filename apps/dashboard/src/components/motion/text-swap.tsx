"use client";

import { AnimatePresence, m } from "framer-motion";

import { cn } from "@/lib/utils";

import { motionSlow } from "./durations";

const SWAP_EASE: [number, number, number, number] = [0.23, 1, 0.32, 1];

/** One truncated line whose text rolls up and out, the same motion as the home hero's word rotator. */
export function TextSwap({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn("relative block min-w-0 overflow-hidden pb-[0.12em] -mb-[0.12em]", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="invisible block truncate">{text}</span>
      <AnimatePresence initial={false}>
        <m.span
          key={text}
          aria-hidden
          className="absolute inset-0 block truncate"
          initial={{ y: "110%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={{ y: "-110%", opacity: 0 }}
          transition={{ duration: motionSlow, ease: SWAP_EASE }}
        >
          {text}
        </m.span>
      </AnimatePresence>
    </span>
  );
}
