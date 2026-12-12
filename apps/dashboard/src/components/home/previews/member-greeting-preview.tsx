"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { CornerDownRight, Hash } from "lucide-react";

import { motionFast } from "@/components/motion/durations";
import { M3_EASE } from "@/components/motion/tokens";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

const CARD_PRESETS = [
  {
    label: "기본",
    surfaceClass: "bg-primary text-primary-foreground",
    accentClass: "bg-primary-control text-primary-control-text",
    tag: "WELCOME",
    title: "서름님을 환영해요",
    sub: "1,234번째 멤버로 합류했어요",
  },
  {
    label: "살롱",
    surfaceClass: "bg-surface-2 text-foreground",
    accentClass: "bg-primary-control text-primary-control-text",
    tag: "NEW MEMBER",
    title: "오늘의 첫 방문이에요",
    sub: "서름님이 문을 두드렸어요",
  },
  {
    label: "파티",
    surfaceClass: "bg-discord-bg text-discord-text",
    accentClass: "bg-discord-primary text-white",
    tag: "PARTY",
    title: "다들 박수로 맞아주세요",
    sub: "서름님이 새 친구로 합류했어요",
  },
  {
    label: "생일",
    surfaceClass: "bg-surface-3 text-foreground",
    accentClass: "bg-primary-control text-primary-control-text",
    tag: "BIRTHDAY",
    title: "서름님, 생일 축하해요!",
    sub: "오늘 하루 가장 따뜻한 순간이 되길",
  },
] as const;

const CONFETTI = [
  { left: "8%", tone: "bg-primary-control", duration: 2.4, delay: 0, rest: 20 },
  { left: "24%", tone: "bg-warning", duration: 3.1, delay: 0.6, rest: 60 },
  { left: "46%", tone: "bg-discord-primary", duration: 2.7, delay: 1.2, rest: 10 },
  { left: "63%", tone: "bg-success", duration: 3.4, delay: 0.3, rest: 80 },
  { left: "81%", tone: "bg-primary-control", duration: 2.2, delay: 0.9, rest: 40 },
  { left: "93%", tone: "bg-warning", duration: 2.9, delay: 1.5, rest: 70 },
] as const;

export function MemberGreetingPreview() {
  const shouldReduce = useReducedMotion();
  const [presetIndex, setPresetIndex] = useState(0);
  const preset = CARD_PRESETS[presetIndex];

  return (
    <div className="flex flex-col overflow-hidden rounded-card bg-discord-embed ring-1 ring-border-subtle">
      <div className="flex items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
        <Hash size={14} className="text-discord-text-muted" aria-hidden />
        <span className="text-xs font-semibold text-discord-text">
          가입-알림
        </span>
      </div>

      <div className="space-y-3 p-4">
        <p className="flex items-center gap-1.5 text-2xs text-discord-text-muted">
          <CornerDownRight size={12} className="shrink-0 text-success" aria-hidden />
          <span>
            <span className="font-bold text-success">서름</span>님이 서버에 참여했어요
          </span>
          <span className="ml-auto">오후 3:21</span>
        </p>

        <div className="flex gap-2.5">
          <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full">
            <Image
              src={SIRU_ASSETS.avatar}
              alt="시루"
              fill
              loading="eager"
              className="object-cover"
              sizes="32px"
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-discord-text">시루</span>
              <span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">
                앱
              </span>
              <span className="text-2xs text-discord-text-muted">오후 3:21</span>
            </div>

            <p className="text-sm leading-relaxed text-discord-text">
              서름님, 시루봇 테스트 서버에 오신 걸 환영해요!
            </p>

            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={preset.label}
                initial={shouldReduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduce ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: motionFast, ease: M3_EASE.effectsFast }}
                className={cn(
                  "relative flex w-full max-w-md flex-col justify-between gap-4 overflow-hidden rounded-card p-5 ring-1 ring-border-subtle",
                  preset.surfaceClass,
                )}
              >
                {CONFETTI.map((piece) => (
                  <m.span
                    key={piece.left}
                    aria-hidden
                    className={cn("pointer-events-none absolute top-0 h-2 w-2 rounded-sm", piece.tone)}
                    style={{ left: piece.left }}
                    initial={false}
                    animate={shouldReduce ? { y: piece.rest } : { y: [-12, 150], rotate: [0, 270] }}
                    transition={{ duration: piece.duration, delay: piece.delay, repeat: Infinity, ease: "linear" }}
                  />
                ))}
                <div className="relative flex items-center justify-between gap-2">
                  <span className={cn("rounded-control-inner px-2 py-0.5 text-2xs font-extrabold tracking-wide", preset.accentClass)}>
                    {preset.tag}
                  </span>
                  <span className="rounded-control-inner bg-background/80 px-2 py-0.5 text-2xs font-extrabold text-foreground">GIF</span>
                </div>

                <div className="relative flex items-center gap-3.5">
                  <m.div
                    animate={shouldReduce ? undefined : { y: [0, -4, 0], rotate: [0, -4, 4, 0] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-1 text-xs font-extrabold text-foreground shadow-sm ring-2 ring-current/20">
                    서름
                  </m.div>
                  <div className="min-w-0">
                    <p className="truncate text-base font-black tracking-tight sm:text-lg">
                      {preset.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs font-semibold opacity-85">
                      {preset.sub}
                    </p>
                  </div>
                </div>
              </m.div>
            </AnimatePresence>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <p className="mr-1 text-2xs font-medium text-discord-text-muted">
                카드 프리셋
              </p>
              {CARD_PRESETS.map((candidate, index) => {
                const selected = presetIndex === index;
                return (
                  <button
                    key={candidate.label}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPresetIndex(index)}
                    className={cn(
                      "min-h-8 cursor-pointer rounded-control-inner px-3 py-1 text-2xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11",
                      selected
                        ? "bg-primary-control text-primary-control-text"
                        : "bg-discord-bg text-discord-text hover:bg-discord-btn-active",
                    )}
                  >
                    {candidate.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
