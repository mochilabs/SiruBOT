"use client";

import { useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { useReducedMotion } from "framer-motion";
import { Clock, Hash, RotateCcw } from "lucide-react";

import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

type DemoStep =
  | { type: "message"; text: string }
  | { type: "delay"; label: string };

const COMMAND_PRESETS: ReadonlyArray<{
  id: string;
  trigger: string;
  steps: readonly DemoStep[];
}> = [
  {
    id: "briefing",
    trigger: "!아침브리핑",
    steps: [
      { type: "message", text: "좋은 아침이에요! 오늘의 일정을 정리해 드릴게요." },
      { type: "delay", label: "1초 대기" },
      { type: "message", text: "오전 9시: 팀 회의\n오후 2시: 코드 리뷰" },
    ],
  },
  {
    id: "rules",
    trigger: "!서버규칙",
    steps: [
      { type: "message", text: "환영해요! 채널을 편하게 쓰기 위한 기본 안내예요." },
      { type: "delay", label: "0.5초 대기" },
      { type: "message", text: "1. 서로 존중하며 대화해요\n2. 음악 요청은 #음악-라운지에서 해 주세요" },
    ],
  },
];

const STEP_MS = 1500;

export function CustomCommandPreview() {
  const shouldReduce = useReducedMotion();
  const { ref, inView } = useInView({ triggerOnce: true, threshold: 0.25 });
  const [presetIndex, setPresetIndex] = useState(0);
  const [runId, setRunId] = useState(0);
  const [step, setStep] = useState(0);

  const preset = COMMAND_PRESETS[presetIndex];

  useEffect(() => {
    if (shouldReduce) {
      setStep(preset.steps.length);
      return undefined;
    }
    if (!inView) return undefined;
    const isLast = step > preset.steps.length;
    const timer = setTimeout(
      () => setStep(isLast ? 0 : step + 1),
      isLast ? STEP_MS + 700 : STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [inView, preset.steps.length, runId, shouldReduce, step]);

  const switchPreset = (idx: number) => {
    setPresetIndex(idx);
    setStep(0);
    setRunId((n) => n + 1);
  };

  return (
    <div
      ref={ref}
      className="flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-card bg-discord-embed ring-1 ring-border-subtle"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-discord-text">
          <Hash size={14} className="shrink-0 text-discord-text-muted" aria-hidden />
          봇-명령어
        </span>
        <div className="ml-auto flex items-center gap-1">
          {COMMAND_PRESETS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={presetIndex === idx}
              onClick={() => switchPreset(idx)}
              className={cn(
                "min-h-8 cursor-pointer rounded-control-inner px-2 py-1 text-2xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
                presetIndex === idx
                  ? "bg-discord-btn-active text-discord-text"
                  : "text-discord-text-muted hover:text-discord-text",
              )}
            >
              {item.trigger}
            </button>
          ))}
          <button
            type="button"
            aria-label="실행 순서 다시 보기"
            onClick={() => {
              setStep(0);
              setRunId((n) => n + 1);
            }}
            className="flex size-8 cursor-pointer items-center justify-center rounded-control-inner text-discord-text-muted transition-colors duration-fast hover:bg-discord-btn-active hover:text-discord-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:size-11"
          >
            <RotateCcw size={13} aria-hidden />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 p-4">
        <div className="flex gap-2.5">
          <span
            aria-hidden
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-2xs font-bold text-discord-text"
          >
            사
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-semibold text-discord-text">
                사용자
              </span>
              <span className="text-2xs text-discord-text-muted">
                오후 8:10
              </span>
            </div>
            <div className="mt-0.5 inline-flex rounded-sm bg-discord-btn-active/70 px-1.5 py-0.5 text-discord-text">
              <span className="text-sm font-semibold">{preset.trigger}</span>
            </div>
          </div>
        </div>

        <div className="flex gap-2.5">
          <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-full">
            <Image
              src={SIRU_ASSETS.avatar}
              alt="시루"
              fill
              loading="eager"
              className="object-cover"
              sizes="28px"
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-discord-text">
                시루
              </span>
              <span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">
                앱
              </span>
              <span className="text-2xs text-discord-text-muted">
                오후 8:10
              </span>
            </div>
            <div className="mt-1 flex flex-col gap-1.5">
              {preset.steps.map((demoStep, index) => {
                const running = step === index + 1;
                if (demoStep.type === "delay") {
                  return (
                    <button
                      key={`${preset.id}-delay`}
                      type="button"
                      onClick={() => setStep(index + 1)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-1.5 rounded-control-inner px-2.5 py-1 text-left transition-colors duration-fast hover:bg-discord-btn-active/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
                        running
                          ? "bg-discord-btn-active/60 text-discord-text"
                          : "text-discord-text-muted",
                      )}
                    >
                      <Clock size={11} aria-hidden />
                      <span className="text-2xs font-bold">
                        {demoStep.label}
                      </span>
                    </button>
                  );
                }
                return (
                  <button
                    key={`${preset.id}-${demoStep.text}`}
                    type="button"
                    onClick={() => setStep(index + 1)}
                    className={cn(
                      "w-full cursor-pointer whitespace-pre-line break-words rounded-control-inner px-2.5 py-1.5 text-left text-sm leading-relaxed transition-colors duration-fast hover:bg-discord-bg/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      running
                        ? "bg-discord-bg font-medium text-discord-text"
                        : "text-discord-text-muted",
                    )}
                  >
                    {demoStep.text}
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
