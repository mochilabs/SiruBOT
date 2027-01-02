"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { findActiveLineIndex } from "@sirubot/utils/lrc";
import { Loader2, Mic2 } from "lucide-react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import type { LyricsPayload } from "@/app/api/servers/[id]/lyrics/route";
import { ExpandChevron } from "@/components/motion/form-icons";
import { TextSwap } from "@/components/motion/text-swap";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { cn } from "@/lib/utils";

import { interpolatedPositionMs, isPositionAdvancing } from "./live-progress-bar";
import {
  changesSpeed,
  type KaraokeLyrics,
  LYRICS_TRANSLATION_POLL_MS,
  LYRICS_VIEW_MODES,
  lyricsEligible,
  lyricsQueryPath,
  lyricsTrackKey,
  type LyricsViewMode,
  readLyricsViewMode,
  toKaraokeLyrics,
  translatedLine,
  writeLyricsViewMode,
} from "./lyrics-sync";

const USER_SCROLL_PAUSE_MS = 4000;

const lyricsFetcher = createApiFetcher<LyricsPayload>("가사를 불러오지 못했어요.");

interface LyricsPanelProps {
  state: LivePlayerState;
  receivedAt: number;
  guildId: string;
  unavailable: boolean;
}

export function LyricsPanel({ state, receivedAt, guildId, unavailable }: LyricsPanelProps) {
  const eligible = lyricsEligible(state);
  const path = lyricsQueryPath(state);
  const { data, error, isLoading, isValidating, mutate } = useGuildResource<LyricsPayload>(guildId, path ?? "/lyrics", {
    fetcher: lyricsFetcher,
    enabled: path !== null,
  });
  // Not SWR's function-form refreshInterval: it is evaluated only when polling starts (before the
  // first response), so a translation that comes back "pending" would never be polled.
  const translationPending = data?.translation?.status === "pending";
  useEffect(() => {
    if (!translationPending) return;
    const timer = setInterval(() => void mutate(), LYRICS_TRANSLATION_POLL_MS);
    return () => clearInterval(timer);
  }, [translationPending, mutate]);
  const speedChanged = changesSpeed(state);
  const lyrics = useMemo(() => (data ? toKaraokeLyrics(data, speedChanged) : null), [data, speedChanged]);
  const trackKey = lyricsTrackKey(state);
  const [openOverride, setOpenOverride] = useState<{ trackKey: string; open: boolean } | null>(null);

  if (!eligible) return null;

  const finished = !isLoading && !isValidating && (data !== undefined || error !== undefined);

  const toggleable = lyrics !== null;
  const open = toggleable && (openOverride?.trackKey === trackKey ? openOverride.open : true);
  const bodyId = `lyrics-body-${trackKey}`;
  const status = lyrics ? null : finished ? "가사를 찾을 수 없어요." : "가사를 찾고 있어요...";

  return (
    <section
      aria-label="노래방 가사"
      className="flex flex-col gap-3 border-t border-border-subtle pt-5"
    >
      <button
        type="button"
        aria-label={toggleable ? "가사" : undefined}
        aria-expanded={toggleable ? open : undefined}
        aria-controls={toggleable ? bodyId : undefined}
        disabled={!toggleable}
        onClick={() => setOpenOverride({ trackKey, open: !open })}
        className={cn(
          "flex min-h-6 w-full cursor-pointer items-center justify-between gap-2 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
          toggleable && "min-h-7 pointer-coarse:min-h-11",
        )}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Mic2 size={16} className="text-muted-foreground" aria-hidden />
          <span className="leading-none">가사</span>
          {status && (
            <span role="status" className="flex items-center gap-1.5 text-xs font-medium leading-none text-muted-foreground">
              {!finished && <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden />}
              {status}
            </span>
          )}
        </span>
        {lyrics && !open && (
          <CollapsedLine
            id={bodyId}
            lyrics={lyrics}
            translation={data?.translation}
            state={state}
            receivedAt={receivedAt}
            unavailable={unavailable}
          />
        )}
        {toggleable && (
          <ExpandChevron open={open} className="shrink-0 text-muted-foreground" />
        )}
      </button>
      {lyrics && open && (
        <div id={bodyId} className="flex flex-col gap-3">
          <LyricsBody
            key={trackKey}
            lyrics={lyrics}
            translation={data?.translation}
            state={state}
            receivedAt={receivedAt}
            unavailable={unavailable}
          />
        </div>
      )}
    </section>
  );
}

type LyricsFollowProps = {
  lyrics: KaraokeLyrics;
  translation: LyricsPayload["translation"];
  state: LivePlayerState;
  receivedAt: number;
  unavailable: boolean;
};

/**
 * 동기화 가사의 현재 줄을 따라가요. 재생이 멈춘 동안은 프레임마다 계산하지 않고
 * 상태 프레임이 바뀔 때 한 번만 다시 계산해요.
 */
function useLyricsActiveLine({ lyrics, state, receivedAt, unavailable }: Omit<LyricsFollowProps, "translation">): number {
  const [activeLine, setActiveLine] = useState(-1);
  const stateRef = useRef({ state, receivedAt, unavailable });
  useLayoutEffect(() => {
    stateRef.current = { state, receivedAt, unavailable };
  });
  useEffect(() => {
    if (!lyrics.synced) return;
    const current = stateRef.current;
    const snapshot = current.unavailable ? { ...current.state, stale: true } : current.state;
    if (!isPositionAdvancing(snapshot)) {
      setActiveLine(findActiveLineIndex(lyrics.lines, interpolatedPositionMs(snapshot, current.receivedAt, Date.now())));
      return;
    }
    let raf = 0;
    const tick = () => {
      const now = stateRef.current;
      const nowSnapshot = now.unavailable ? { ...now.state, stale: true } : now.state;
      setActiveLine(findActiveLineIndex(lyrics.lines, interpolatedPositionMs(nowSnapshot, now.receivedAt, Date.now())));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lyrics, state]);
  return activeLine;
}

function CollapsedLine({
  id,
  lyrics,
  translation,
  state,
  receivedAt,
  unavailable,
}: {
  id: string;
  lyrics: KaraokeLyrics;
  translation: LyricsPayload["translation"];
} & LyricsFollowProps) {
  const [viewMode, setViewMode] = useState<LyricsViewMode>("both");
  useEffect(() => {
    setViewMode(readLyricsViewMode());
  }, []);
  const activeLine = useLyricsActiveLine({ lyrics, state, receivedAt, unavailable });

  const text = lyrics.synced
    ? (lyrics.lines[activeLine]?.text ?? "")
    : (lyrics.plainText.split(/\r?\n/).find((line) => line.trim()) ?? "");

  const translated = text && translation?.status === "ready" ? translatedLine(translation.lines, text) : null;
  const showOriginal = !translated || viewMode !== "translation";
  const showTranslation = Boolean(translated) && viewMode !== "original";

  return (
    // flex-wrap: when original and translation don't fit on one row, the translation drops to a second line.
    <span id={id} aria-live="off" className="flex min-w-0 flex-1 flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5 text-center">
      {showOriginal && <TextSwap text={text || "♪"} className="max-w-full text-sm font-medium text-muted-foreground" />}
      {showTranslation && translated && <TextSwap text={translated} className="max-w-full text-xs text-muted-foreground" />}
    </span>
  );
}

function LyricsFrame({ children, controls }: { children: React.ReactNode; controls?: React.ReactNode }) {
  return (
    <>
      {controls && <div className="flex flex-wrap items-center justify-end gap-2">{controls}</div>}
      {children}
    </>
  );
}

function LyricsBody({ lyrics, translation, state, receivedAt, unavailable }: LyricsFollowProps) {
  const translationLines = translation?.status === "ready" ? translation.lines : null;
  const translationPending = translation?.status === "pending";
  const [viewMode, setViewMode] = useState<LyricsViewMode>("both");
  useEffect(() => {
    setViewMode(readLyricsViewMode());
  }, []);
  const changeViewMode = (mode: LyricsViewMode) => {
    setViewMode(mode);
    writeLyricsViewMode(mode);
  };
  const showOriginal = !translationLines || viewMode !== "translation";
  const showTranslation = Boolean(translationLines) && viewMode !== "original";
  const activeLine = useLyricsActiveLine({ lyrics, state, receivedAt, unavailable });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLLIElement | null>>([]);
  const pausedUntilRef = useRef(0);
  const firstScrollRef = useRef(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const pause = () => {
      pausedUntilRef.current = Date.now() + USER_SCROLL_PAUSE_MS;
    };
    container.addEventListener("wheel", pause, { passive: true });
    container.addEventListener("touchmove", pause, { passive: true });
    container.addEventListener("pointerdown", pause, { passive: true });
    container.addEventListener("keydown", pause);
    return () => {
      container.removeEventListener("wheel", pause);
      container.removeEventListener("touchmove", pause);
      container.removeEventListener("pointerdown", pause);
      container.removeEventListener("keydown", pause);
    };
  }, [lyrics.synced]);

  useEffect(() => {
    const container = containerRef.current;
    const element = lineRefs.current[activeLine];
    if (!container || !element || activeLine < 0) return;
    if (Date.now() < pausedUntilRef.current) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const top = element.offsetTop - container.clientHeight / 2 + element.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, top), behavior: reduceMotion || firstScrollRef.current ? "auto" : "smooth" });
    firstScrollRef.current = false;
  }, [activeLine]);

  const viewToggle = translationLines ? (
    <div role="radiogroup" aria-label="가사 보기 방식" className="flex items-center rounded-control bg-surface-1 p-0.5">
      {LYRICS_VIEW_MODES.map((mode) => (
        <button
          key={mode.value}
          type="button"
          role="radio"
          aria-checked={viewMode === mode.value}
          onClick={() => changeViewMode(mode.value)}
          className={cn(
            "min-h-7 cursor-pointer rounded-control-inner px-2.5 text-xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
            viewMode === mode.value ? "bg-primary/10 text-primary-text" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {mode.label}
        </button>
      ))}
    </div>
  ) : translationPending ? (
    <span role="status" className="text-xs text-muted-foreground">
      한국어 번역 준비 중
    </span>
  ) : null;

  return (
    <LyricsFrame controls={viewToggle}>
      <div
        ref={containerRef}
        tabIndex={0}
        aria-label="가사 목록"
        className="relative h-44 overflow-y-auto rounded-control-inner bg-surface-1 px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-72"
      >
        {lyrics.synced ? (
          <ol className="space-y-3 py-[4.5rem] text-center sm:py-32">
            {lyrics.lines.map((line, index) => {
              const active = index === activeLine;
              if (!line.text) {
                return (
                  <li
                    key={index}
                    ref={(el) => {
                      lineRefs.current[index] = el;
                    }}
                    aria-hidden
                    className="text-base text-muted-foreground"
                  >
                    ♪
                  </li>
                );
              }
              const translated = translatedLine(translationLines, line.text);
              const originalVisible = showOriginal || !translated;
              return (
                <li
                  key={index}
                  ref={(el) => {
                    lineRefs.current[index] = el;
                  }}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "text-balance break-words text-base transition-colors duration-fast sm:text-lg",
                    active ? "font-bold text-foreground" : "font-medium text-muted-foreground",
                  )}
                >
                  {originalVisible && line.text}
                  {translated && showTranslation && (
                    <span className={cn("block", originalVisible && "mt-0.5 text-sm font-medium", active && originalVisible && "text-foreground/80")}>
                      {translated}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="space-y-2 break-words text-center text-sm leading-relaxed text-foreground">
            {lyrics.plainText.split(/\r?\n/).map((text, index) => {
              if (!text.trim()) return <div key={index} aria-hidden className="h-3" />;
              const translated = translatedLine(translationLines, text);
              const originalVisible = showOriginal || !translated;
              return (
                <p key={index}>
                  {originalVisible && text}
                  {translated && showTranslation && (
                    <span className={cn("block", originalVisible && "text-xs text-muted-foreground")}>{translated}</span>
                  )}
                </p>
              );
            })}
          </div>
        )}
      </div>
    </LyricsFrame>
  );
}
