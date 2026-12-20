"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, m, type MotionValue, useReducedMotion } from "framer-motion";
import { ChevronDown, Hash, Volume2 } from "lucide-react";

import { CURSOR_MOVE_S, CURSOR_PRESS_MS, HIDDEN_CURSOR, MockCursor, type MockCursorState, pointInside } from "@/components/home/mock-cursor";
import { motionFast } from "@/components/motion/durations";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import {
  BOT_AVATAR,
  EASE_OUT,
  MEMBER_GROUPS,
  MEMBER_STATUS,
  type Phase,
  QUICK_COMMANDS,
  SERVER_NAME,
  type ShowcasePlayerSync,
  SIDEBAR_CATEGORIES,
  slideConfigs,
  useAnimationTracks,
} from "./data";
import { COMMAND_MENTION } from "./discord-primitives";
import { Exchange } from "./exchange";

const TYPE_MS = 48;
const HOLD_AFTER_CLICK_MS = 2400;
const HOLD_NO_TARGET_MS = 3200;

export interface DiscordCommandAnimationProps {
  activeSlide?: number;
  active?: boolean;
  compactSidebar?: boolean;
  hideSidebar?: boolean;
  showMembers?: boolean;
  playerSync?: ShowcasePlayerSync;
  scrollProgress?: MotionValue<number>;
  className?: string;
  onSelectSlide?: (index: number) => void;
  onUserInteract?: () => void;
  onDone?: () => void;
}

export function DiscordCommandAnimation({
  activeSlide = 0,
  active = true,
  compactSidebar = false,
  hideSidebar = false,
  showMembers = false,
  playerSync,
  scrollProgress,
  className,
  onSelectSlide,
  onUserInteract,
  onDone,
}: DiscordCommandAnimationProps) {
  const { featured } = useAnimationTracks();
  const slides = useMemo(
    () =>
      slideConfigs.map((slide) => {
        if (slide.id === "play") return { ...slide, args: `검색어:${featured.title}` };
        if (slide.id === "musicPanel") return { ...slide, args: featured.title };
        return slide;
      }),
    [featured.title],
  );
  const safeIndex = Math.min(Math.max(activeSlide, 0), slides.length - 1);
  const currentSlide = slides[safeIndex];
  const shouldReduce = useReducedMotion();
  const isEvent = Boolean(currentSlide.event);
  const fullText = [currentSlide.command, currentSlide.args].filter(Boolean).join(" ");

  const [slideTrail, setSlideTrail] = useState<{ current: number; previous: number | null }>({
    current: safeIndex,
    previous: safeIndex === 0 ? 1 : null,
  });
  if (slideTrail.current !== safeIndex) setSlideTrail({ current: safeIndex, previous: slideTrail.current });
  const previousIndex = slideTrail.current === safeIndex ? slideTrail.previous : slideTrail.current;
  const previousSlide = previousIndex === null ? null : slides[previousIndex];

  const initialSettledRef = useRef(true);
  const [phase, setPhase] = useState<Phase>("reply");
  const [typed, setTyped] = useState(fullText.length);
  const [focused, setFocused] = useState(false);
  const [clicked, setClicked] = useState(false);
  const [cursor, setCursor] = useState<MockCursorState>(HIDDEN_CURSOR);
  const cursorPlacedRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const handleUserInteract = () => {
    setPhase("reply");
    setTyped(fullText.length);
    setFocused(false);
    setCursor((prev) => (prev.visible ? { ...prev, visible: false, pressed: false } : prev));
    onUserInteract?.();
  };

  useEffect(() => {
    if (!scrollProgress || shouldReduce) return undefined;
    const applyScrollProgress = (raw: number) => {
      const p = Math.min(1, Math.max(0, raw));
      setCursor((prev) => (prev.visible ? { ...prev, visible: false, pressed: false } : prev));
      if (p < 0.36) {
        const nextTyped = Math.max(1, Math.round((p / 0.36) * fullText.length));
        setPhase("typing");
        setFocused(true);
        setTyped(nextTyped);
        setClicked(false);
      } else if (p < 0.48) {
        setPhase("sent");
        setFocused(false);
        setTyped(fullText.length);
        setClicked(false);
      } else if (p < 0.58) {
        setPhase("thinking");
        setFocused(false);
        setTyped(fullText.length);
        setClicked(false);
      } else {
        setPhase("reply");
        setFocused(false);
        setTyped(fullText.length);
        setClicked(Boolean(currentSlide.hasTarget) && p >= 0.84);
      }
    };
    applyScrollProgress(scrollProgress.get());
    return scrollProgress.on("change", applyScrollProgress);
  }, [scrollProgress, safeIndex, fullText, currentSlide.hasTarget, shouldReduce]);

  useEffect(() => {
    if (scrollProgress && !shouldReduce) return undefined;
    if (!active) {
      setCursor((prev) => (prev.visible ? { ...prev, visible: false, pressed: false } : prev));
      return undefined;
    }
    const isInitialSettled = initialSettledRef.current;
    initialSettledRef.current = false;

    if (shouldReduce) {
      setPhase("reply");
      setTyped(fullText.length);
      setFocused(false);
      setClicked(false);
      return undefined;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(setTimeout(fn, ms));
    };

    const center = (el: Element | null | undefined) => {
      const card = cardRef.current;
      return card && el ? pointInside(card, el) : null;
    };
    const moveTo = (el: Element | null | undefined) => {
      const p = center(el);
      if (p) setCursor((prev) => ({ ...prev, ...p, visible: true }));
    };
    const click = () => {
      setCursor((prev) => ({ ...prev, pressed: true, tick: prev.tick + 1 }));
      at(CURSOR_PRESS_MS, () => setCursor((prev) => ({ ...prev, pressed: false })));
    };

    // 명령어가 바뀌어도 커서는 마지막 자리에서 이어서 움직여요. 처음 한 번만 오른쪽 아래에서 시작해요.
    const card = cardRef.current;
    if (card && !cursorPlacedRef.current) {
      cursorPlacedRef.current = true;
      setCursor({ x: card.clientWidth - 40, y: card.clientHeight - 6, visible: false, pressed: false, tick: 0 });
    }

    let t = 0;

    if (isInitialSettled) {
      setPhase("reply");
      setTyped(fullText.length);
      setFocused(false);
      setClicked(false);
      t = 900;
    } else if (isEvent) {
      // 멤버 입장·퇴장이나 게시된 패널은 누가 명령을 치지 않아도 시루가 먼저 보내요.
      setPhase("sent");
      setTyped(0);
      setFocused(false);
      setClicked(false);
      t = 520;
      at(t, () => setPhase("reply"));
      t += 900;
    } else {
      setPhase("typing");
      setTyped(0);
      setFocused(false);
      setClicked(false);

      t = 220;
      at(t, () => moveTo(composerRef.current));
      t += CURSOR_MOVE_S * 1000 + 100;
      at(t, () => {
        click();
        setFocused(true);
      });
      t += 260;

      for (let i = 1; i <= fullText.length; i += 1) {
        at(t + i * TYPE_MS, () => setTyped(i));
      }
      t += fullText.length * TYPE_MS + 320;

      at(t, () => {
        setPhase("sent");
        setFocused(false);
      });
      t += 340;
      at(t, () => setPhase("thinking"));
      t += 620;
      at(t, () => setPhase("reply"));
      t += 680;
    }

    if (currentSlide.hasTarget) {
      at(t, () => moveTo(cardRef.current?.querySelector("[data-current] [data-target]")));
      t += CURSOR_MOVE_S * 1000 + 200;
      at(t, () => {
        click();
        setClicked(true);
      });
      t += HOLD_AFTER_CLICK_MS;
    } else {
      t += HOLD_NO_TARGET_MS;
    }
    at(t, () => onDoneRef.current?.());

    return () => timers.forEach(clearTimeout);
  }, [safeIndex, active, shouldReduce, fullText, isEvent, currentSlide.hasTarget, scrollProgress]);

  const composing = phase === "typing" && !isEvent;
  const showAutocomplete = composing && focused && typed > 0 && !shouldReduce && !currentSlide.plain;
  const commandLength = currentSlide.command.length;
  const typedCommand = fullText.slice(0, Math.min(typed, commandLength));
  const typedArgs = fullText.slice(commandLength, typed);

  return (
    <Card
      ref={cardRef}
      variant="raised"
      padding="none"
      className={cn(
        "relative flex flex-row gap-0 overflow-hidden border-0 bg-discord-bg font-sans shadow-md ring-1 ring-border-subtle",
        className,
      )}
    >
      {!hideSidebar && (
        <div
          className={cn(
            "hidden shrink-0 flex-col justify-between border-r border-discord-btn-active bg-discord-embed",
            compactSidebar ? "w-36 xl:flex" : "w-48 md:flex",
          )}
        >
          <div>
            <div className="flex h-11 shrink-0 items-center gap-2 border-b border-discord-btn-active px-3.5">
              <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-control text-3xs font-bold text-primary-control-text">
                {SERVER_NAME.slice(0, 1)}
              </span>
              <span className="truncate text-xs font-bold text-discord-text">{SERVER_NAME}</span>
            </div>

            <div className="space-y-3 p-2">
              {SIDEBAR_CATEGORIES.map((category) => (
                <div key={category.name} className="space-y-0.5">
                  <p className="flex items-center gap-0.5 px-0.5 pb-0.5 text-2xs font-semibold text-discord-text-muted">
                    <ChevronDown size={11} className="shrink-0" aria-hidden />
                    {category.name}
                  </p>
              {category.channels.map((ch) => {
                const isCurrent = ch.name === currentSlide.channel;
                const { slideIndex } = ch;
                if (slideIndex === undefined) {
                  return (
                    <div key={ch.name} className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-discord-text-muted">
                      <Hash size={13} className="shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{ch.name}</span>
                    </div>
                  );
                }
                return (
                  <div key={ch.name} className="space-y-1">
                    <button
                      type="button"
                      aria-pressed={isCurrent}
                      aria-label={`${ch.name} 채널 예시 보기`}
                      onClick={() => {
                        onSelectSlide?.(slideIndex);
                        handleUserInteract();
                      }}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-1.5 rounded-control-inner px-2 py-1.5 text-left text-xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isCurrent
                          ? "bg-discord-btn-active text-discord-text"
                          : "text-discord-text-muted hover:bg-discord-btn-active/50 hover:text-discord-text",
                      )}
                    >
                      {ch.voice ? (
                        <Volume2 size={13} className="shrink-0" aria-hidden />
                      ) : (
                        <Hash size={13} className="shrink-0" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1 truncate">{ch.name}</span>
                    </button>
                    {ch.voice && (
                      <div className="flex items-center gap-1.5 pl-6 pr-2 text-2xs text-discord-text-muted">
                        <span className="relative h-4 w-4 shrink-0 overflow-hidden rounded-full ring-1 ring-discord-voice">
                          <Image src={BOT_AVATAR} alt="" fill loading="eager" className="object-cover" sizes="16px" />
                        </span>
                        <span className="truncate font-medium text-discord-text">시루</span>
                        <span className="ml-auto rounded-sm bg-discord-primary px-1 py-px text-3xs font-bold text-white">
                          앱
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-discord-btn-active px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-2xs font-bold text-discord-voice">
              <span className="size-1.5 rounded-full bg-discord-voice" aria-hidden />
              <span>음성 연결됨</span>
            </div>
            <p className="mt-0.5 truncate text-2xs text-discord-text-muted">음악-라운지 · {SERVER_NAME}</p>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-discord-btn-active px-4">
          {currentSlide.voice ? (
            <Volume2 size={15} className="shrink-0 text-discord-text-muted" aria-hidden />
          ) : (
            <Hash size={15} className="shrink-0 text-discord-text-muted" aria-hidden />
          )}
          <span className="truncate text-sm font-semibold text-discord-text">{currentSlide.channel}</span>
          {!compactSidebar && (
            <>
              <span className="hidden h-3.5 w-px bg-discord-btn-active sm:inline-block" aria-hidden />
              <span className="hidden truncate text-xs text-discord-text-muted sm:inline">{currentSlide.topic}</span>
            </>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="mt-auto flex min-h-0 flex-col justify-end gap-3 overflow-hidden p-3 [mask-image:linear-gradient(to_bottom,transparent_0%,black_8%,black_100%)] sm:gap-3.5 sm:px-5">
            {previousSlide && (
              <Exchange
                key={`prev-${previousIndex}`}
                slide={previousSlide}
                phase="reply"
                clicked
                playing={false}
                muted
              />
            )}
            <Exchange
              key={`current-${safeIndex}`}
              slide={currentSlide}
              phase={phase}
              clicked={clicked}
              playing={active}
              playerSync={playerSync}
              onInteract={handleUserInteract}
            />
          </div>
        </div>

        <div className="relative border-t border-discord-btn-active p-3 sm:px-4">
          <AnimatePresence>
            {showAutocomplete && (
              <m.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: motionFast, ease: EASE_OUT }}
                className="absolute inset-x-3 bottom-[calc(100%+0.35rem)] z-10 rounded-control border border-discord-btn-active bg-discord-embed p-2 shadow-lg sm:inset-x-4"
              >
                <div className="flex items-center gap-2.5 rounded-control-inner bg-discord-btn-active/75 px-2.5 py-2">
                  <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full">
                    <Image src={BOT_AVATAR} alt="" fill loading="eager" className="object-cover" sizes="24px" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-discord-text">
                      {currentSlide.command}
                      {currentSlide.args ? (
                        <span className="ml-1.5 font-medium text-discord-text-muted">{currentSlide.args}</span>
                      ) : null}
                    </p>
                    <p className="truncate text-2xs text-discord-text-muted">{currentSlide.hint}</p>
                  </div>
                  <span className="shrink-0 text-2xs font-semibold text-discord-text-muted">시루</span>
                </div>
              </m.div>
            )}
          </AnimatePresence>

          <div className="mb-2 flex items-center gap-1 overflow-x-auto">
            {QUICK_COMMANDS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  onSelectSlide?.(chip.slide);
                  handleUserInteract();
                }}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-2xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  safeIndex === chip.slide
                    ? "bg-discord-primary text-white"
                    : "bg-discord-btn-active text-discord-text hover:bg-discord-btn-hover",
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <div
            ref={composerRef}
            className={cn(
              "flex min-h-10 items-center rounded-control bg-discord-embed px-3 py-2 text-sm text-discord-text transition-shadow duration-fast",
              focused && "ring-1 ring-discord-primary",
            )}
          >
            {composing && typed > 0 ? (
              <span className="min-w-0 truncate">
                <span className={COMMAND_MENTION}>{typedCommand}</span>
                {typedArgs}
              </span>
            ) : (
              <span className="text-discord-text-muted">#{currentSlide.channel}에 메시지 보내기</span>
            )}
            {focused && composing && (
              <span aria-hidden className="ml-px h-4 w-0.5 shrink-0 bg-discord-text motion-safe:animate-pulse" />
            )}
          </div>
        </div>

      </div>

      {showMembers && (
        <div className="hidden w-40 shrink-0 flex-col gap-3 overflow-hidden bg-discord-embed p-3 md:flex">
          {MEMBER_GROUPS.map((group) => (
            <div key={group.name}>
              <p className="mb-1 px-1 text-2xs font-bold text-discord-text-muted">{group.name} — {group.members.length}</p>
              <ul className="space-y-0.5">
                {group.members.map((member) => (
                  <li key={member.name} className="flex items-center gap-2 rounded-control-inner px-1 py-1">
                    <span className="relative shrink-0">
                      <span className="flex size-6 items-center justify-center rounded-full bg-discord-btn-active text-3xs font-bold text-discord-text">
                        {member.name.slice(0, 1)}
                      </span>
                      <span className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-discord-embed", MEMBER_STATUS[member.status])} aria-hidden />
                    </span>
                    <span className={cn("min-w-0 flex-1 truncate text-xs font-semibold", member.status === "offline" ? "text-discord-text-muted" : "text-discord-text")}>{member.name}</span>
                    {member.role && <span className="shrink-0 rounded-sm bg-discord-btn-active px-1 py-px text-3xs font-bold text-discord-text">{member.role}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <MockCursor cursor={cursor} />
    </Card>
  );
}
