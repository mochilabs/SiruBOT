"use client";

import { useEffect, useRef, useState } from "react";

import {
  PlayPauseIcon,
  type RepeatIconMode,
  RepeatModeIcon,
  ShuffleIcon,
  SkipDirectionIcon,
  type VolumeIconLevel,
  VolumeMuteIcon,
} from "@/components/motion/player-icons";
import {
  BellAlertIcon,
  BookmarkPinIcon,
  CopyCheckIcon,
  LockToggleIcon,
  RefreshSpinIcon,
  TrashConfirmIcon,
} from "@/components/motion/ui-icons";
import { FavoriteHeart } from "@/components/player/favorite-heart";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";

import { SectionHeader, Showcase, ShowcaseRow } from "./shared";

const REPEAT_LABELS: Record<RepeatIconMode, string> = {
  off: "꺼짐",
  queue: "전체 반복",
  track: "한 곡 반복",
};

const REPEAT_NEXT: Record<RepeatIconMode, RepeatIconMode> = {
  off: "queue",
  queue: "track",
  track: "off",
};

const VOLUME_LABELS: Record<VolumeIconLevel, string> = {
  high: "크게",
  low: "작게",
  muted: "음소거",
};

const VOLUME_NEXT: Record<VolumeIconLevel, VolumeIconLevel> = {
  high: "low",
  low: "muted",
  muted: "high",
};

function FavoriteHeartDemo() {
  const [filled, setFilled] = useState(false);
  const [burst, setBurst] = useState(0);

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className={`pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${filled ? "text-primary-text" : "text-muted-foreground"}`}
        icon={<FavoriteHeart filled={filled} burstKey={burst} />}
        aria-pressed={filled}
        aria-label="즐겨찾기"
        onClick={() => {
          if (filled) setFilled(false);
          else {
            setFilled(true);
            setBurst((n) => n + 1);
          }
        }}
      />
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setFilled(false);
          setBurst(0);
        }}
      >
        초기화
      </Button>
    </>
  );
}

function ThemeSwitcherDemo() {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const isDark = theme === "dark";

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className={`pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${isDark ? "text-muted-foreground hover:text-foreground" : "text-primary-text"}`}
        icon={<ThemeSwitcher theme={theme} />}
        aria-pressed={!isDark}
        aria-label={isDark ? "라이트 모드로 전환" : "다크 모드로 전환"}
        onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
      />
      <span className="text-xs text-muted-foreground">{isDark ? "다크 (달)" : "라이트 (해)"}</span>
    </>
  );
}

export function MicroAnimationsSection() {
  const [playing, setPlaying] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatIconMode>("off");
  const [volumeLevel, setVolumeLevel] = useState<VolumeIconLevel>("high");
  const [shuffled, setShuffled] = useState(false);
  const [shuffleBurst, setShuffleBurst] = useState(0);
  const [prevBurst, setPrevBurst] = useState(0);
  const [nextBurst, setNextBurst] = useState(0);

  const [copied, setCopied] = useState(false);
  const [refreshBurst, setRefreshBurst] = useState(0);
  const [refreshLoop, setRefreshLoop] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [locked, setLocked] = useState(true);
  const [bellActive, setBellActive] = useState(false);
  const [bellBurst, setBellBurst] = useState(0);
  const [trashArmed, setTrashArmed] = useState(false);

  const copyTimerRef = useRef<number>(undefined);
  const trashTimerRef = useRef<number>(undefined);

  useEffect(() => {
    return () => {
      window.clearTimeout(copyTimerRef.current);
      window.clearTimeout(trashTimerRef.current);
    };
  }, []);

  const handleCopy = () => {
    setCopied(true);
    window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const handleTrash = () => {
    window.clearTimeout(trashTimerRef.current);
    if (!trashArmed) {
      setTrashArmed(true);
      trashTimerRef.current = window.setTimeout(() => setTrashArmed(false), 2500);
    } else {
      setTrashArmed(false);
    }
  };

  return (
    <section>
      <SectionHeader
        id="micro-animations"
        title="MicroAnimations"
        description="버튼 클릭에 따라 형태가 변하는 상태 전환 마이크로 애니메이션 모음입니다."
      />
      <Showcase>
        <div className="space-y-8">
          <div className="grid gap-6 sm:grid-cols-2">
            <ShowcaseRow label="FavoriteHeart (하트 → 음표 → 하트)">
              <FavoriteHeartDemo />
            </ShowcaseRow>

            <ShowcaseRow label="ThemeSwitcher (달 상승 · 해 회전)">
              <ThemeSwitcherDemo />
            </ShowcaseRow>
          </div>

          <div className="space-y-6 border-t border-border-subtle pt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              플레이어 · 오디오 컨트롤
            </p>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              <ShowcaseRow label="PlayPauseIcon (재생 ↔ 일시정지)">
                <Button
                  variant={playing ? "primary" : "secondary"}
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<PlayPauseIcon playing={playing} />}
                  aria-pressed={playing}
                  aria-label={playing ? "일시정지" : "재생"}
                  onClick={() => setPlaying((p) => !p)}
                />
                <span className="text-xs text-muted-foreground">{playing ? "재생 중" : "일시정지"}</span>
              </ShowcaseRow>

              <ShowcaseRow label="RepeatModeIcon (3단계 순환)">
                <Button
                  variant={repeatMode === "off" ? "ghost" : "state-toggle"}
                  active={repeatMode !== "off"}
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<RepeatModeIcon mode={repeatMode} />}
                  aria-label={`반복 모드: ${REPEAT_LABELS[repeatMode]}`}
                  onClick={() => setRepeatMode((m) => REPEAT_NEXT[m])}
                />
                <span className="text-xs text-muted-foreground">{REPEAT_LABELS[repeatMode]}</span>
              </ShowcaseRow>

              <ShowcaseRow label="VolumeMuteIcon (음량 · 음소거)">
                <Button
                  variant={volumeLevel === "muted" ? "danger" : "ghost"}
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<VolumeMuteIcon level={volumeLevel} />}
                  aria-label={`음량: ${VOLUME_LABELS[volumeLevel]}`}
                  onClick={() => setVolumeLevel((v) => VOLUME_NEXT[v])}
                />
                <span className="text-xs text-muted-foreground">{VOLUME_LABELS[volumeLevel]}</span>
              </ShowcaseRow>

              <ShowcaseRow label="ShuffleIcon (셔플 교차)">
                <Button
                  variant={shuffled ? "state-toggle" : "ghost"}
                  active={shuffled}
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<ShuffleIcon active={shuffled} burstKey={shuffleBurst} />}
                  aria-pressed={shuffled}
                  aria-label="셔플 전환"
                  onClick={() => {
                    setShuffled((s) => !s);
                    setShuffleBurst((n) => n + 1);
                  }}
                />
                <span className="text-xs text-muted-foreground">{shuffled ? "켜짐" : "꺼짐"}</span>
              </ShowcaseRow>

              <ShowcaseRow label="SkipDirectionIcon (이전 · 다음 반동)">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<SkipDirectionIcon direction="prev" burstKey={prevBurst} />}
                  aria-label="이전 곡"
                  onClick={() => setPrevBurst((n) => n + 1)}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<SkipDirectionIcon direction="next" burstKey={nextBurst} />}
                  aria-label="다음 곡"
                  onClick={() => setNextBurst((n) => n + 1)}
                />
              </ShowcaseRow>
            </div>
          </div>

          <div className="space-y-6 border-t border-border-subtle pt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              UI 액션 · 피드백 컨트롤
            </p>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              <ShowcaseRow label="CopyCheckIcon (복사 완료)">
                <Button
                  variant={copied ? "state-toggle" : "ghost"}
                  active={copied}
                  size="sm"
                  icon={<CopyCheckIcon copied={copied} />}
                  onClick={handleCopy}
                >
                  {copied ? "복사됨" : "복사하기"}
                </Button>
              </ShowcaseRow>

              <ShowcaseRow label="RefreshSpinIcon (새로고침 · 로딩)">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<RefreshSpinIcon spinning={refreshLoop} burstKey={refreshBurst} />}
                  aria-label="새로고침"
                  onClick={() => setRefreshBurst((n) => n + 1)}
                />
                <Button
                  size="sm"
                  variant={refreshLoop ? "state-toggle" : "ghost"}
                  active={refreshLoop}
                  onClick={() => setRefreshLoop((v) => !v)}
                >
                  {refreshLoop ? "스핀 중지" : "연속 회전"}
                </Button>
              </ShowcaseRow>

              <ShowcaseRow label="BookmarkPinIcon (저장)">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={`pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${bookmarked ? "text-primary-text" : "text-muted-foreground"}`}
                  icon={<BookmarkPinIcon saved={bookmarked} />}
                  aria-pressed={bookmarked}
                  aria-label="북마크"
                  onClick={() => setBookmarked((b) => !b)}
                />
                <span className="text-xs text-muted-foreground">{bookmarked ? "저장됨" : "저장 안 됨"}</span>
              </ShowcaseRow>

              <ShowcaseRow label="LockToggleIcon (채널 잠금)">
                <Button
                  variant={locked ? "state-toggle" : "ghost"}
                  active={locked}
                  size="sm"
                  icon={<LockToggleIcon locked={locked} />}
                  aria-pressed={locked}
                  onClick={() => setLocked((l) => !l)}
                >
                  {locked ? "잠금됨" : "열림"}
                </Button>
              </ShowcaseRow>

              <ShowcaseRow label="BellAlertIcon (알림 울림)">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={`pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${bellActive ? "text-primary-text" : "text-muted-foreground"}`}
                  icon={<BellAlertIcon active={bellActive} burstKey={bellBurst} />}
                  aria-pressed={bellActive}
                  aria-label="알림 전환"
                  onClick={() => {
                    setBellActive((a) => !a);
                    setBellBurst((n) => n + 1);
                  }}
                />
                <span className="text-xs text-muted-foreground">{bellActive ? "알림 켜짐" : "꺼짐"}</span>
              </ShowcaseRow>

              <ShowcaseRow label="TrashConfirmIcon (2단계 삭제 확인)">
                <Button
                  variant={trashArmed ? "danger" : "ghost"}
                  size="sm"
                  icon={<TrashConfirmIcon armed={trashArmed} />}
                  onClick={handleTrash}
                >
                  {trashArmed ? "한 번 더 누르면 삭제" : "삭제"}
                </Button>
              </ShowcaseRow>
            </div>
          </div>
        </div>
      </Showcase>
    </section>
  );
}
