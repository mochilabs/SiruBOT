"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, m, useInView, useReducedMotion } from "framer-motion";
import { ArrowRight, LayoutDashboard, ListMusic, Music2, Pause, Play, Sparkles } from "lucide-react";

import {
  DiscordCommandAnimation,
  slideConfigs,
} from "@/components/home/discord-command-animation";
import { ROTATING_WORDS, WordRotator } from "@/components/home/word-rotator";
import { motionBase, motionFast, motionSlow } from "@/components/motion/durations";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const HERO_HIGHLIGHTS = [
  {
    id: "music",
    label: "음악 재생",
    detail: "자동 추천, 믹서, 실시간 가사",
    icon: Music2,
    slideIndex: 0,
    matches: [0, 1, 3, 7],
  },
  {
    id: "ai",
    label: "AI 대화",
    detail: "장기 기억, 웹 검색, 봇 제어",
    icon: Sparkles,
    slideIndex: 2,
    matches: [2],
  },
  {
    id: "util",
    label: "플레이리스트 · 유틸",
    detail: "웹 동기화, 날씨, 미니게임",
    icon: ListMusic,
    slideIndex: 5,
    matches: [4, 5, 6],
  },
] as const;

const SLIDE_CAPTIONS: readonly string[] = [
  "곡 제목이나 링크로 바로 검색하고 재생해요",
  "버튼 하나로 일시정지, 건너뛰기, 반복을 조작해요",
  "자연어로 대화하며 음악 재생이나 서버 설정까지 맡겨요",
  "지금 듣는 곡 분위기에 맞는 다음 곡을 추천해요",
  "지역별 현재 날씨와 미세먼지를 카드로 바로 확인해요",
  "저장해 둔 내 플레이리스트를 명령어 한 줄로 틀어요",
  "주사위, 숫자 맞추기 등 가벼운 미니게임을 즐겨요",
  "남은 대기열과 총 재생 시간을 바로 확인해요",
];

export function HeroSection() {
  const [activeSlide, setActiveSlide] = useState(0);
  const heroRef = useRef<HTMLElement>(null);
  const shouldReduce = useReducedMotion();

  const heroInView = useInView(heroRef, { amount: 0.2 });
  const [pageVisible, setPageVisible] = useState(true);
  useEffect(() => {
    const sync = () => setPageVisible(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  const [paused, setPaused] = useState(false);
  const [headlineHover, setHeadlineHover] = useState(false);
  const playing = heroInView && pageVisible && !paused;

  const tabListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = tabListRef.current;
    const tab = list?.children[activeSlide] as HTMLElement | undefined;
    if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({
      left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2,
      behavior: shouldReduce ? "auto" : "smooth",
    });
  }, [activeSlide, shouldReduce]);

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = slideConfigs.length - 1;
    const next =
      event.key === "ArrowRight" ? (activeSlide + 1) % slideConfigs.length
      : event.key === "ArrowLeft" ? (activeSlide + last) % slideConfigs.length
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    setActiveSlide(next);
    (tabListRef.current?.children[next] as HTMLElement | undefined)?.focus();
  };

  return (
    <section
      ref={heroRef}
      id="hero-section"
      className="relative overflow-hidden"
    >
      <div className="relative mx-auto grid w-full max-w-7xl items-center gap-8 px-4 pb-10 pt-8 sm:gap-10 sm:px-6 sm:pb-20 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] lg:gap-12 lg:px-8 lg:pb-24 lg:pt-10 xl:gap-16">
        <div className="flex min-w-0 flex-col items-start gap-5 text-left sm:gap-6">
          <h1
            onPointerEnter={(event) => event.pointerType === "mouse" && setHeadlineHover(true)}
            onPointerLeave={() => setHeadlineHover(false)}
            className="text-[clamp(2.05rem,9vw,2.85rem)] font-extrabold leading-[1.16] tracking-tight text-balance text-foreground break-keep sm:text-5xl lg:text-[clamp(2.5rem,3.8vw,3.375rem)]"
          >
            음악부터 AI까지,
            <br />
            <span className="text-primary-text">
              {shouldReduce ? ROTATING_WORDS[0] : <WordRotator running={playing && !headlineHover} />}
            </span>
            <br />
            시루봇 하나면 돼요
          </h1>

          <p className="max-w-xl text-[0.9375rem] font-medium leading-relaxed text-muted-foreground break-keep sm:text-lg">
            명령어는 Discord에서, 설정과 실시간 제어는 웹 대시보드에서.
            <br className="hidden sm:inline" /> 초대 후 바로 사용할 수 있어요.
          </p>

          <div className="flex flex-wrap items-center justify-start gap-2.5 sm:gap-3">
            <Link
              href="/invite"
              className={cn(
                buttonVariants({ variant: "cta", size: "xl" }),
                "group h-11 px-4 text-sm sm:px-5 sm:text-base",
              )}
            >
              지금 초대하기
              <ArrowRight
                size={16}
                aria-hidden
                className="transition-transform duration-fast group-hover:translate-x-0.5"
              />
            </Link>
            <Link
              href="/servers"
              className={cn(
                buttonVariants({ variant: "secondary", size: "xl" }),
                "h-11 px-4 text-sm sm:px-5 sm:text-base",
              )}
            >
              <LayoutDashboard size={16} aria-hidden />
              대시보드 열기
            </Link>
          </div>

          <div className="grid w-full grid-cols-1 gap-1 border-t border-border-subtle pt-4 sm:grid-cols-3 sm:gap-2 sm:pt-5">
            {HERO_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              const isMatched = (item.matches as readonly number[]).includes(activeSlide);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSlide(item.slideIndex)}
                  className={cn(
                    "group flex min-w-0 cursor-pointer items-start gap-2.5 rounded-row px-2.5 py-2 text-left transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
                    isMatched ? "bg-surface-2/60" : "",
                  )}
                >
                  <Icon
                    size={15}
                    aria-hidden
                    className={cn(
                      "mt-0.5 shrink-0 transition-colors duration-fast",
                      isMatched ? "text-primary-text" : "text-muted-foreground group-hover:text-foreground",
                    )}
                  />
                  <span className="min-w-0">
                    <span
                      className={cn(
                        "block truncate text-xs font-bold transition-colors duration-fast",
                        isMatched ? "text-primary-text" : "text-foreground",
                      )}
                    >
                      {item.label}
                    </span>
                    <span className="block truncate text-2xs text-muted-foreground/80">
                      {item.detail}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-1">
            <div
              ref={tabListRef}
              role="tablist"
              aria-label="Discord 명령어 예시"
              onKeyDown={onTabKeyDown}
              className="relative flex min-w-0 flex-1 scrollbar-none items-center gap-0.5 overflow-x-auto sm:flex-wrap sm:overflow-visible lg:flex-nowrap lg:justify-between"
            >
              {slideConfigs.map((slide, index) => {
                const isActive = activeSlide === index;
                return (
                  <button
                    key={slide.command}
                    id={`hero-tab-${index}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls="hero-demo-panel"
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setActiveSlide(index)}
                    className={cn(
                      "relative min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-control px-2.5 py-2 text-xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9 sm:py-1.5",
                      isActive
                        ? "text-primary-text"
                        : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                    )}
                  >
                    {isActive && (
                      <m.span
                        layoutId="hero-active-tab"
                        aria-hidden
                        className="absolute inset-0 -z-10 rounded-control bg-primary/10"
                        transition={shouldReduce ? { duration: 0 } : { duration: motionFast, ease: [0.23, 1, 0.32, 1] }}
                      />
                    )}
                    {slide.command}
                  </button>
                );
              })}
            </div>
            {!shouldReduce && (
              <button
                type="button"
                aria-label={paused ? "데모 재생" : "데모 일시정지"}
                aria-pressed={paused}
                onClick={() => setPaused((prev) => !prev)}
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted-foreground transition-[color,background-color,transform] duration-fast hover:bg-surface-2 hover:text-foreground active:scale-95 sm:size-9"
              >
                <span className="relative flex size-4 items-center justify-center">
                  <AnimatePresence initial={false} mode="popLayout">
                    <m.span
                      key={paused ? "play" : "pause"}
                      className="flex"
                      initial={{ rotate: -180, scale: 0.4, opacity: 0 }}
                      animate={{ rotate: 0, scale: 1, opacity: 1, transition: { duration: motionSlow, ease: [0.23, 1, 0.32, 1] } }}
                      exit={{ rotate: 180, scale: 0.4, opacity: 0, transition: { duration: motionBase, ease: [0.23, 1, 0.32, 1] } }}
                    >
                      {paused ? <Play size={16} fill="currentColor" aria-hidden /> : <Pause size={16} fill="currentColor" aria-hidden />}
                    </m.span>
                  </AnimatePresence>
                </span>
              </button>
            )}
          </div>
          <div
            id="hero-demo-panel"
            role="tabpanel"
            aria-labelledby={`hero-tab-${activeSlide}`}
            className="min-w-0"
          >
            <p className="sr-only">
              Discord에서 {slideConfigs[activeSlide].command} 명령어를 쓰면 시루가 응답하는 예시 화면이에요.
            </p>
            <DiscordCommandAnimation
              activeSlide={activeSlide}
              active={playing}
              onDone={() =>
                setActiveSlide((prev) => (prev + 1) % slideConfigs.length)
              }
            />
          </div>
          <div className="flex items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
            <AnimatePresence mode="wait" initial={false}>
              <m.p
                key={activeSlide}
                initial={shouldReduce ? { opacity: 1 } : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduce ? { opacity: 1 } : { opacity: 0, y: -4 }}
                transition={{ duration: motionFast, ease: "easeOut" }}
                className="min-w-0 truncate font-medium"
              >
                <span className="mr-1.5 font-bold text-primary-text">{slideConfigs[activeSlide].command}</span>
                {SLIDE_CAPTIONS[activeSlide]}
              </m.p>
            </AnimatePresence>
            <span className="shrink-0 text-2xs font-semibold tabular-nums text-muted-foreground/70">
              {activeSlide + 1} / {slideConfigs.length}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
