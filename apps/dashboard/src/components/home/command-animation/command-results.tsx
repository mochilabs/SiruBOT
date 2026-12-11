"use client";

import { type ReactNode, useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
} from "lucide-react";

import { SiruIcon } from "@/components/home/siru-icon";
import { motionFast } from "@/components/motion/durations";
import { cn } from "@/lib/utils";

import { EASE_OUT, type ShowcasePlayerSync, type SlideConfig, useAnimationTracks } from "./data";
import {
  COMMAND_MENTION,
  Container,
  DiscordButton,
  EqualizerBars,
  Footer,
  formatDuration,
  Heading,
  NodeMeta,
  Section,
  Separator,
  Subtext,
  TrackTitle,
} from "./discord-primitives";

function PlayResult({
  clicked,
  onViewQueue,
}: {
  clicked: boolean;
  onViewQueue: () => void;
}) {
  const { featured } = useAnimationTracks();
  return (
    <Container>
      <Subtext>
        <span className="inline-flex items-center gap-1.5">
          <SiruIcon name="musicNote" size={12} />
          노래를 대기열 4번에 추가했어요.
        </span>
      </Subtext>
      <Section thumbnail={featured.thumbnail}>
        <Heading>
          <TrackTitle>{featured.title}</TrackTitle>
          <span className="ml-1.5 align-middle text-2xs font-medium tabular-nums text-discord-text-muted">
            ({formatDuration(featured.duration)})
          </span>
        </Heading>
        <Subtext>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex min-w-0 items-center gap-1">
              <SiruIcon name="cd" size={12} className="shrink-0" />
              <span className="truncate">{featured.artist}</span>
            </span>
            <span className={cn(COMMAND_MENTION, "shrink-0 leading-4")}>@사용자</span>
          </span>
        </Subtext>
        <Subtext>대기열 3곡 남음 · 12:36 재생 예정</Subtext>
      </Section>
      <div className="flex">
        <DiscordButton
          target
          pressed={clicked}
          label="대기열 보기"
          onClick={onViewQueue}
          className="px-3 max-sm:min-h-11"
        >
          <ListMusic size={12} aria-hidden />
          대기열 보기
        </DiscordButton>
      </div>
    </Container>
  );
}

function NowPlayingResult({
  clicked,
  playing,
  playerSync,
  onInteract,
}: {
  clicked: boolean;
  playing: boolean;
  playerSync?: ShowcasePlayerSync;
  onInteract?: () => void;
}) {
  const shouldReduce = useReducedMotion();
  const { nowPlaying } = useAnimationTracks();
  const [localTrackIdx, setLocalTrackIdx] = useState(0);
  const [localPlaying, setLocalPlaying] = useState(true);
  const [repeatOn, setRepeatOn] = useState(false);
  const [localLiked, setLocalLiked] = useState(false);
  const [localElapsed, setLocalElapsed] = useState(0);

  useEffect(() => {
    if (playerSync) return;
    if (clicked) {
      setLocalTrackIdx(1);
      setLocalElapsed(0);
    } else {
      setLocalTrackIdx(0);
      setLocalElapsed(0);
    }
  }, [clicked, playerSync]);

  const trackIdx = playerSync
    ? Math.min(Math.max(playerSync.trackIdx, 0), nowPlaying.length - 1)
    : localTrackIdx;
  const userPlaying = playerSync ? playerSync.isPlaying : localPlaying;
  const liked = playerSync ? playerSync.liked : localLiked;
  const isPlaying = playing && userPlaying;

  useEffect(() => {
    if (playerSync || !isPlaying || shouldReduce) return undefined;
    const timer = setInterval(() => {
      setLocalElapsed((prev) => (prev + 1) % 30);
    }, 1000);
    return () => clearInterval(timer);
  }, [playerSync, isPlaying, shouldReduce]);

  const track = nowPlaying[trackIdx];
  const position = playerSync
    ? Math.round((Math.min(100, Math.max(0, playerSync.progressPct)) / 100) * track.duration)
    : Math.min(track.duration, (trackIdx === 0 ? 43 : 4) + localElapsed);
  const progressWidth = playerSync
    ? Math.min(100, Math.max(0, playerSync.progressPct))
    : (position / track.duration) * 100;

  return (
    <Container>
      <div className="flex items-center justify-between gap-2">
        <Subtext>
          <span className={COMMAND_MENTION}>#음악-라운지</span> 에서 재생 중
        </Subtext>
        <EqualizerBars playing={isPlaying} />
      </div>
      <Section thumbnail={track.thumbnail}>
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={track.title}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: motionFast }}
            className="space-y-1"
          >
            <Heading>
              <TrackTitle>{track.title}</TrackTitle>
            </Heading>
            <Subtext>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="inline-flex min-w-0 items-center gap-1">
                  <SiruIcon name="cd" size={12} className="shrink-0" />
                  <span className="truncate">{track.artist}</span>
                </span>
                <span className={cn(COMMAND_MENTION, "shrink-0 leading-4")}>@사용자</span>
              </span>
            </Subtext>
            <div className="flex items-center gap-2 pt-0.5 text-2xs tabular-nums text-discord-text-muted">
              <span data-discord-elapsed>{formatDuration(position)}</span>
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-discord-btn-active">
                <div
                  className="h-full rounded-full bg-primary-control transition-[width] duration-fast"
                  style={{ width: `${progressWidth}%` }}
                />
              </div>
              <span>{formatDuration(track.duration)}</span>
            </div>
          </m.div>
        </AnimatePresence>
      </Section>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <DiscordButton
          label="Discord 이전 곡"
          onClick={() => {
            const prevIdx = (trackIdx + nowPlaying.length - 1) % nowPlaying.length;
            if (playerSync) playerSync.onSelectTrack(prevIdx);
            else {
              setLocalTrackIdx(prevIdx);
              setLocalElapsed(0);
              setLocalPlaying(true);
            }
            onInteract?.();
          }}
        >
          <SkipBack size={13} fill="currentColor" aria-hidden />
        </DiscordButton>
        <DiscordButton
          label={userPlaying ? "Discord 일시정지" : "Discord 재생"}
          active={!userPlaying}
          onClick={() => {
            if (playerSync) playerSync.onTogglePlay();
            else setLocalPlaying((p) => !p);
            onInteract?.();
          }}
        >
          {userPlaying ? (
            <Pause size={13} fill="currentColor" aria-hidden />
          ) : (
            <Play size={13} fill="currentColor" aria-hidden />
          )}
        </DiscordButton>
        <DiscordButton
          target
          pressed={clicked}
          label="Discord 다음 곡"
          onClick={() => {
            const nextIdx = (trackIdx + 1) % nowPlaying.length;
            if (playerSync) playerSync.onSelectTrack(nextIdx);
            else {
              setLocalTrackIdx(nextIdx);
              setLocalElapsed(0);
              setLocalPlaying(true);
            }
            onInteract?.();
          }}
        >
          <SkipForward size={13} fill="currentColor" aria-hidden />
        </DiscordButton>
        <DiscordButton
          label="Discord 정지"
          onClick={() => {
            if (playerSync) playerSync.onStop();
            else {
              setLocalPlaying(false);
              setLocalElapsed(0);
            }
            onInteract?.();
          }}
        >
          <Square size={12} fill="currentColor" aria-hidden />
        </DiscordButton>
        <DiscordButton
          label="Discord 반복"
          active={repeatOn}
          onClick={() => {
            setRepeatOn((r) => !r);
            onInteract?.();
          }}
        >
          <Repeat size={13} aria-hidden />
        </DiscordButton>
        <DiscordButton
          label="Discord 좋아요"
          active={liked}
          onClick={() => {
            if (playerSync) playerSync.onToggleLike();
            else setLocalLiked((l) => !l);
            onInteract?.();
          }}
        >
          <Heart size={13} className={cn(liked && "fill-primary-control text-primary-control")} aria-hidden />
        </DiscordButton>
      </div>
      <Separator />
      <Footer left={<NodeMeta />} right="다음 곡 3곡 대기 중" />
    </Container>
  );
}

function RecommendResult() {
  const { playing, queued } = useAnimationTracks();
  const picks = [...queued, playing];
  return (
    <Container>
      <Heading>추천곡 {picks.length}곡을 대기열에 추가했어요.</Heading>
      <Separator />
      <ol className="space-y-1">
        {picks.map((track, index) => (
          <li key={track.title} className="flex items-baseline gap-2 text-xs text-discord-text">
            <span className="w-3 shrink-0 text-2xs tabular-nums text-discord-text-muted">{index + 1}</span>
            <span className="min-w-0 flex-1 truncate font-semibold">{track.title}</span>
            <span className="hidden shrink-0 text-2xs text-discord-text-muted sm:inline">{track.artist}</span>
            <span className="shrink-0 text-2xs tabular-nums text-discord-text-muted">{formatDuration(track.duration)}</span>
          </li>
        ))}
      </ol>
      <Footer left={<NodeMeta />} />
    </Container>
  );
}

function PlaylistResult() {
  const { playing, queued } = useAnimationTracks();
  const preview = [playing, ...queued];
  const total = preview.reduce((acc, track) => acc + track.duration, 0);
  return (
    <Container>
      <Section thumbnail={preview[0].thumbnail}>
        <Heading>
          <span className="inline-flex items-center gap-1.5">
            <SiruIcon name="scroll" size={14} />
            재생목록의 노래 12곡이 추가되었어요.
          </span>
        </Heading>
        <Subtext>
          <strong className="font-semibold text-discord-text">내 노래모음</strong> · 약 {Math.round((total * 3) / 60)}분
        </Subtext>
      </Section>
      <Separator />
      <div className="space-y-1">
        <Subtext>추가된 곡 미리보기</Subtext>
        {preview.map((track, index) => (
          <p key={track.title} className="flex items-baseline gap-1.5 text-xs leading-snug text-discord-text">
            <span className="shrink-0 rounded-sm bg-discord-btn-active px-1 text-2xs tabular-nums text-discord-text">
              #{index + 1}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{track.title}</span>
            <span className="shrink-0 text-2xs tabular-nums text-discord-text-muted">{formatDuration(track.duration)}</span>
          </p>
        ))}
        <Subtext>외 8곡</Subtext>
      </div>
      <Footer left={<NodeMeta />} />
    </Container>
  );
}

function QueueResult({ clicked, onInteract }: { clicked: boolean; onInteract?: () => void }) {
  const { featured, playing, queued } = useAnimationTracks();
  const pages = [queued, [featured]];
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(clicked ? 1 : 0);
  }, [clicked]);

  return (
    <Container>
      <Heading>
        <span className="inline-flex items-center gap-1.5">
          <SiruIcon name="clipboard" size={14} />
          대기열 · 총 4곡
        </span>
      </Heading>
      <Subtext>
        지금 재생 중 · <strong className="font-semibold text-discord-text">{playing.title}</strong>
      </Subtext>
      <Separator />
      <AnimatePresence mode="wait" initial={false}>
        <m.ol
          key={page}
          initial={{ opacity: 0, x: 6 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -6 }}
          transition={{ duration: motionFast }}
          className="space-y-1"
        >
          {pages[page].map((track, index) => (
            <li key={track.title} className="flex items-baseline gap-2 text-xs text-discord-text">
              <span className="w-3 shrink-0 text-2xs tabular-nums text-discord-text-muted">
                {page * 3 + index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{track.title}</span>
              <span className="shrink-0 text-2xs tabular-nums text-discord-text-muted">{formatDuration(track.duration)}</span>
            </li>
          ))}
        </m.ol>
      </AnimatePresence>
      <div className="flex items-center gap-2">
        <DiscordButton
          label="이전 대기열 페이지"
          onClick={() => {
            setPage((p) => (p === 0 ? 1 : 0));
            onInteract?.();
          }}
        >
          <ChevronLeft size={14} aria-hidden />
        </DiscordButton>
        <span className="text-2xs tabular-nums text-discord-text-muted">{page + 1} / 2</span>
        <DiscordButton
          target
          pressed={clicked}
          label="다음 대기열 페이지"
          onClick={() => {
            setPage((p) => (p === 1 ? 0 : 1));
            onInteract?.();
          }}
        >
          <ChevronRight size={14} aria-hidden />
        </DiscordButton>
      </div>
    </Container>
  );
}

function ChatResult() {
  const { featured } = useAnimationTracks();
  return (
    <Container>
      <div className="inline-flex items-center gap-1.5 rounded-control-inner bg-discord-bg px-2 py-1 text-2xs font-semibold text-discord-text-muted">
        <Check size={12} className="text-discord-voice" aria-hidden />
        도구 실행 · 음악 검색 및 대기열 추가
      </div>
      <p className="text-sm leading-snug text-discord-text">
        비 오는 날 듣기 좋은 <strong className="font-semibold">{featured.title}</strong>
        <span className="text-discord-text-muted"> ({featured.artist})</span>를 대기열에 추가했어요.
      </p>
    </Container>
  );
}

function WeatherResult() {
  return (
    <Container>
      <div className="relative aspect-[960/320] w-full">
        <Image
          src="/images/demo-weather.png"
          alt="서울 현재 날씨 18도, 맑음, 체감 17도, 습도 45%"
          fill
          loading="eager"
          className="object-contain"
          sizes="(min-width: 1024px) 480px, 90vw"
          unoptimized
        />
      </div>
      <Subtext>서울, 대한민국 · 지금 날씨</Subtext>
    </Container>
  );
}

function DiceResult({ clicked, onInteract }: { clicked: boolean; onInteract?: () => void }) {
  const [roll, setRoll] = useState<[number, number]>([3, 5]);

  useEffect(() => {
    setRoll(clicked ? [6, 4] : [3, 5]);
  }, [clicked]);

  const reroll = () => {
    const nextA = Math.floor(Math.random() * 6) + 1;
    const nextB = Math.floor(Math.random() * 6) + 1;
    setRoll([nextA, nextB]);
    onInteract?.();
  };

  const [a, b] = roll;
  return (
    <Container>
      <Subtext>
        <span className="inline-flex items-center gap-1.5">
          <SiruIcon name="dice" size={13} />
          주사위를 굴렸어요 (2d6)
        </span>
      </Subtext>
      <AnimatePresence mode="wait" initial={false}>
        <m.p
          key={`${a}-${b}`}
          initial={{ opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: motionFast, ease: EASE_OUT }}
          className="text-2xl font-bold tabular-nums text-discord-text"
        >
          {a} + {b} = <span className="text-discord-light">{a + b}</span>
        </m.p>
      </AnimatePresence>
      <div className="flex">
        <DiscordButton target pressed={clicked} label="주사위 다시 굴리기" onClick={reroll} className="px-3">
          <SiruIcon name="dice" size={13} />
          다시 굴리기
        </DiscordButton>
      </div>
    </Container>
  );
}

function TextResult({ title, note }: { title: string; note: string }) {
  return (
    <Container>
      <Heading>{title}</Heading>
      <Subtext>{note}</Subtext>
    </Container>
  );
}

export function commandResult(
  slide: SlideConfig,
  clicked: boolean,
  playing: boolean,
  playerSync?: ShowcasePlayerSync,
  onSelectSlide?: (index: number) => void,
  onInteract?: () => void,
): ReactNode {
  switch (slide.command) {
    case "/재생":
      return (
        <PlayResult
          clicked={clicked}
          onViewQueue={() => {
            onSelectSlide?.(3);
            onInteract?.();
          }}
        />
      );
    case "/음악 추천":
      return <RecommendResult />;
    case "/플레이리스트 재생":
      return <PlaylistResult />;
    case "/대기열 목록":
      return <QueueResult clicked={clicked} onInteract={onInteract} />;
    case "@시루":
      return <ChatResult />;
    case "/날씨 지금":
      return <WeatherResult />;
    case "/주사위":
      return <DiceResult clicked={clicked} onInteract={onInteract} />;
    case "/tts 말하기":
      return <TextResult title="재생 중인 곡 위에 문장을 읽어드려요." note="“5분 뒤에 시작할게요”" />;
    case "/출석":
      return <TextResult title="출석 완료! 12일 연속 출석 중이에요." note="내일 다시 출석하면 스트릭이 이어져요." />;
    default:
      return <NowPlayingResult clicked={clicked} playing={playing} playerSync={playerSync} onInteract={onInteract} />;
  }
}
