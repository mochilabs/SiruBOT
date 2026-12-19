"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { m } from "framer-motion";
import { ArrowRight } from "lucide-react";

import { motionBase, motionFast } from "@/components/motion/durations";
import { cn } from "@/lib/utils";

import { commandResult, MusicPanelMessage } from "./command-results";
import { BOT_AVATAR, EASE_OUT, GREETING_MEMBER, type Phase, PHASES, type ShowcasePlayerSync, type SlideConfig } from "./data";
import { COMMAND_MENTION } from "./discord-primitives";

export interface ExchangeProps {
  slide: SlideConfig;
  phase: Phase;
  clicked: boolean;
  playing: boolean;
  muted?: boolean;
  playerSync?: ShowcasePlayerSync;
  onInteract?: () => void;
}

type Enter = false | { opacity: number; y: number };

function UserMessage({ slide, enter }: { slide: SlideConfig; enter: Enter }) {
  return (
    <m.div initial={enter} animate={{ opacity: 1, y: 0 }} transition={{ duration: motionFast, ease: EASE_OUT }} className="flex gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-xs font-bold text-discord-text">
        사
      </div>
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold text-discord-text">사용자</span>
          <span className="text-2xs text-discord-text-muted">오후 8:12</span>
        </div>
        <p className="mt-1 text-sm text-discord-text">
          {slide.command ? <span className={COMMAND_MENTION}>{slide.command}</span> : null}
          {slide.args && <span>{slide.command ? " " : ""}{slide.args}</span>}
        </p>
      </div>
    </m.div>
  );
}

function BotMessage({ enter, children }: { enter: Enter; children: ReactNode }) {
  return (
    <m.div initial={enter} animate={{ opacity: 1, y: 0 }} transition={{ duration: motionFast, ease: EASE_OUT }} className="flex gap-3">
      <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full">
        <Image src={BOT_AVATAR} alt="시루" fill loading="eager" className="object-cover" sizes="36px" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-sm font-semibold text-discord-text">시루</span>
          <span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
          <span className="text-2xs text-discord-text-muted">오후 8:12</span>
        </div>
        {children}
      </div>
    </m.div>
  );
}

function Thinking() {
  return (
    <p className="flex items-center gap-1.5 text-sm text-discord-text-muted">
      시루가 생각하는 중
      <span aria-hidden className="flex gap-0.5">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="h-1 w-1 rounded-full bg-discord-text-muted motion-safe:animate-pulse"
            style={{ animationDelay: `${dot * 180}ms` }}
          />
        ))}
      </span>
    </p>
  );
}

export function Exchange({ slide, phase, clicked, playing, muted = false, playerSync, onInteract }: ExchangeProps) {
  const reached = (target: Phase) => PHASES.indexOf(phase) >= PHASES.indexOf(target);
  const enter: Enter = muted ? false : { opacity: 0, y: 10 };
  const event = slide.event;
  // 입장 인사는 Discord의 입장 메시지가 먼저 뜨고 시루가 이어서 보내요.
  const showBot = event === "join" ? reached("reply") : event ? reached("sent") : reached("thinking");
  const thinking = !event && phase === "thinking";
  const wrapperClass = cn("space-y-3.5 transition-opacity duration-base", muted && "pointer-events-none opacity-45");

  if (slide.id === "musicPanel") {
    // 고정 패널 위로 곡 제목을 치면, 봇이 입력을 지우고 같은 패널 메시지를 재생 중 화면으로 고쳐요.
    const inputVisible = phase === "sent" || phase === "thinking";
    return (
      <div data-current={muted ? undefined : ""} aria-hidden={muted} inert={muted} className={wrapperClass}>
        <BotMessage enter={false}>
          <MusicPanelMessage state={phase === "reply" ? "playing" : "idle"} playing={playing && !muted} onInteract={onInteract} />
        </BotMessage>
        {inputVisible && <UserMessage slide={slide} enter={enter} />}
      </div>
    );
  }

  return (
    <div data-current={muted ? undefined : ""} aria-hidden={muted} inert={muted} className={wrapperClass}>
      {event === "join" && reached("sent") && (
        <m.p
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionFast, ease: EASE_OUT }}
          className="flex items-center gap-3 text-sm text-discord-text-muted"
        >
          <span className="flex w-9 shrink-0 justify-center">
            <ArrowRight size={16} className="text-discord-voice" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="font-semibold text-discord-text">{GREETING_MEMBER}</span>님이 서버에 들어왔어요.
            <span className="ml-2 text-2xs">오후 8:12</span>
          </span>
        </m.p>
      )}

      {!event && reached("sent") && <UserMessage slide={slide} enter={enter} />}

      {showBot && (
        <BotMessage enter={enter}>
          {thinking ? (
            <Thinking />
          ) : (
            <m.div
              initial={muted ? false : { opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: motionBase, ease: EASE_OUT }}
            >
              {commandResult(slide, clicked, playing && !muted, muted ? undefined : playerSync, onInteract)}
            </m.div>
          )}
        </BotMessage>
      )}
    </div>
  );
}
