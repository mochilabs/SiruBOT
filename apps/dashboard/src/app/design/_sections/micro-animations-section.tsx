"use client";

import { type ComponentType, useEffect, useRef, useState } from "react";
import { m, useReducedMotion } from "framer-motion";

import { CheckBoxIcon } from "@/components/motion/check-box-icon";
import {
  AddCheckIcon,
  ExpandChevron,
  EyeToggleIcon,
  LiveDotIcon,
  PowerToggleIcon,
  ScrollTopArrow,
  SearchClearIcon,
  SendFlyIcon,
  type SubmitIconState,
  SubmitStateIcon,
  UploadProgressIcon,
} from "@/components/motion/form-icons";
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
  ActivityPulseIcon,
  ChartBarsIcon,
  GridTilesIcon,
  ListMusicIcon,
  type TabIconProps,
  UserNodIcon,
} from "@/components/motion/tab-icons";
import { M3_SPRING } from "@/components/motion/tokens";
import {
  BellAlertIcon,
  BookmarkPinIcon,
  CopyCheckIcon,
  LockToggleIcon,
  RefreshSpinIcon,
  TrashConfirmIcon,
} from "@/components/motion/ui-icons";
import { FavoriteHeart } from "@/components/player/favorite-heart";
import { SegmentedControl } from "@/components/primitives/segmented-control";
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

const TAB_DEMOS: { label: string; Icon: ComponentType<TabIconProps> }[] = [
  { label: "상태", Icon: ActivityPulseIcon },
  { label: "차트", Icon: ChartBarsIcon },
  { label: "프로필", Icon: UserNodIcon },
  { label: "플레이리스트", Icon: ListMusicIcon },
  { label: "대시보드", Icon: GridTilesIcon },
];

function TabBarDemo() {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {TAB_DEMOS.map(({ label, Icon }, index) => {
          const active = activeIndex === index;
          return (
            <Button
              key={label}
              variant={active ? "state-toggle" : "ghost"}
              active={active}
              size="sm"
              aria-pressed={active}
              icon={<Icon active={active} size={20} />}
              onClick={() => setActiveIndex(index)}
            >
              {label}
            </Button>
          );
        })}
        <Button size="sm" variant="ghost" onClick={() => setActiveIndex(null)}>
          초기화
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        탭을 누르면 해당 아이콘이 한 번 움직여요. 이미 켜진 탭을 다시 눌러도 움직이지 않아요.
      </p>
    </div>
  );
}

const SUBMIT_NEXT: Record<SubmitIconState, SubmitIconState> = {
  idle: "loading",
  loading: "success",
  success: "error",
  error: "idle",
};

const SUBMIT_LABELS: Record<SubmitIconState, string> = {
  idle: "대기",
  loading: "저장 중",
  success: "저장됨",
  error: "실패",
};

function ResetButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" onClick={onClick}>
      초기화
    </Button>
  );
}

function FormStateDemos() {
  const [submit, setSubmit] = useState<SubmitIconState>("idle");
  const [uploading, setUploading] = useState(false);
  const [uploadDone, setUploadDone] = useState(false);
  const [added, setAdded] = useState(false);
  const [powerOn, setPowerOn] = useState(false);
  const [eyeVisible, setEyeVisible] = useState(true);
  const [hasQuery, setHasQuery] = useState(false);
  const [open, setOpen] = useState(false);
  const [sendBurst, setSendBurst] = useState(0);
  const [live, setLive] = useState(true);
  const [topBurst, setTopBurst] = useState(0);
  const [checked, setChecked] = useState(false);

  const cycleUpload = () => {
    if (!uploading && !uploadDone) setUploading(true);
    else if (uploading) {
      setUploading(false);
      setUploadDone(true);
    } else setUploadDone(false);
  };

  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <ShowcaseRow label="SubmitStateIcon (로딩 · 성공 · 실패)">
        <Button
          size="sm"
          variant={submit === "error" ? "danger" : submit === "success" ? "state-toggle" : "secondary"}
          active={submit === "success"}
          icon={<SubmitStateIcon state={submit} />}
          onClick={() => setSubmit((state) => SUBMIT_NEXT[state])}
        >
          {SUBMIT_LABELS[submit]}
        </Button>
        <ResetButton onClick={() => setSubmit("idle")} />
      </ShowcaseRow>

      <ShowcaseRow label="UploadProgressIcon (업로드 → 완료)">
        <Button
          size="sm"
          variant={uploadDone ? "state-toggle" : "secondary"}
          active={uploadDone}
          icon={<UploadProgressIcon uploading={uploading} done={uploadDone} />}
          onClick={cycleUpload}
        >
          {uploadDone ? "완료" : uploading ? "올리는 중" : "업로드"}
        </Button>
        <ResetButton
          onClick={() => {
            setUploading(false);
            setUploadDone(false);
          }}
        />
      </ShowcaseRow>

      <ShowcaseRow label="AddCheckIcon (추가 → 완료)">
        <Button
          size="sm"
          variant={added ? "state-toggle" : "secondary"}
          active={added}
          icon={<AddCheckIcon added={added} />}
          onClick={() => setAdded((v) => !v)}
        >
          {added ? "추가됨" : "추가"}
        </Button>
        <ResetButton onClick={() => setAdded(false)} />
      </ShowcaseRow>

      <ShowcaseRow label="PowerToggleIcon (켜질 때 링 그리기)">
        <Button
          size="sm"
          variant={powerOn ? "state-toggle" : "ghost"}
          active={powerOn}
          aria-pressed={powerOn}
          icon={<PowerToggleIcon on={powerOn} />}
          onClick={() => setPowerOn((v) => !v)}
        >
          {powerOn ? "켜짐" : "꺼짐"}
        </Button>
        <ResetButton onClick={() => setPowerOn(false)} />
      </ShowcaseRow>

      <ShowcaseRow label="EyeToggleIcon (눈꺼풀 · 사선)">
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={eyeVisible}
          icon={<EyeToggleIcon visible={eyeVisible} />}
          onClick={() => setEyeVisible((v) => !v)}
        >
          {eyeVisible ? "보임" : "숨김"}
        </Button>
        <ResetButton onClick={() => setEyeVisible(true)} />
      </ShowcaseRow>

      <ShowcaseRow label="SearchClearIcon (돋보기 ↔ 지우기)">
        <Button
          size="sm"
          variant="ghost"
          icon={<SearchClearIcon hasQuery={hasQuery} />}
          onClick={() => setHasQuery((v) => !v)}
        >
          {hasQuery ? "검색어 있음" : "검색어 없음"}
        </Button>
        <ResetButton onClick={() => setHasQuery(false)} />
      </ShowcaseRow>

      <ShowcaseRow label="ExpandChevron (펼침 회전)">
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          icon={<ExpandChevron open={open} />}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "펼쳐짐" : "접힘"}
        </Button>
        <ResetButton onClick={() => setOpen(false)} />
      </ShowcaseRow>

      <ShowcaseRow label="CheckBoxIcon (체크 · 박스 눌림)">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
          <input type="checkbox" className="peer sr-only" checked={checked} onChange={() => setChecked((v) => !v)} />
          <CheckBoxIcon checked={checked} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
          {checked ? "선택됨" : "선택 안 됨"}
        </label>
        <ResetButton onClick={() => setChecked(false)} />
      </ShowcaseRow>

      <ShowcaseRow label="SendFlyIcon (종이비행기)">
        <Button
          size="sm"
          variant="secondary"
          icon={<SendFlyIcon burstKey={sendBurst} />}
          onClick={() => setSendBurst((n) => n + 1)}
        >
          보내기
        </Button>
        <ResetButton onClick={() => setSendBurst(0)} />
      </ShowcaseRow>

      <ShowcaseRow label="LiveDotIcon (방송 중 점)">
        <span className={live ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
          <LiveDotIcon live={live} size={20} />
        </span>
        <Button size="sm" variant="ghost" onClick={() => setLive((v) => !v)}>
          {live ? "방송 종료" : "방송 시작"}
        </Button>
        <ResetButton onClick={() => setLive(true)} />
      </ShowcaseRow>

      <ShowcaseRow label="ScrollTopArrow (맨 위로)">
        <Button
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          icon={<ScrollTopArrow burstKey={topBurst} />}
          aria-label="맨 위로 가기"
          onClick={() => setTopBurst((n) => n + 1)}
        />
        <ResetButton onClick={() => setTopBurst(0)} />
      </ShowcaseRow>
    </div>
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
        description="버튼 클릭에 따라 형태가 변하는 상태 전환 마이크로 애니메이션 모음이에요."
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
          <div className="space-y-6 border-t border-border-subtle pt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">탭 바</p>
            <TabBarDemo />
          </div>

          <div className="space-y-6 border-t border-border-subtle pt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">폼과 상태</p>
            <FormStateDemos />
          </div>

          <div className="space-y-6 border-t border-border-subtle pt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">M3 스프링 물리 (Spatial · Effects)</p>
            <M3PhysicsDemo />
          </div>
        </div>
      </Showcase>
    </section>
  );
}

const SCHEME_OPTIONS = [
  { value: "expressive", label: "Expressive" },
  { value: "standard", label: "Standard" },
] as const;

type MotionScheme = (typeof SCHEME_OPTIONS)[number]["value"];

const SPATIAL_ROWS = [
  { key: "fastSpatial", label: "Fast Spatial", hint: "스위치 · 버튼 · 칩" },
  { key: "defaultSpatial", label: "Default Spatial", hint: "시트 · 다이얼로그 · 내비" },
  { key: "slowSpatial", label: "Slow Spatial", hint: "큰 레이아웃 이동" },
] as const;

const EFFECTS_ROWS = [
  { key: "fastEffects", label: "Fast Effects", hint: "호버 · 색상" },
  { key: "defaultEffects", label: "Default Effects", hint: "페이드 · 투명도" },
  { key: "slowEffects", label: "Slow Effects", hint: "화면 전환 페이드" },
] as const;

function M3PhysicsDemo() {
  const [scheme, setScheme] = useState<MotionScheme>("expressive");
  const [moved, setMoved] = useState(false);
  const [lit, setLit] = useState(false);
  const reduce = useReducedMotion();
  const springs = M3_SPRING[scheme];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl label="M3 모션 스킴" size="sm" value={scheme} options={SCHEME_OPTIONS} onChange={setScheme} />
        <Button size="sm" variant="secondary" onClick={() => setMoved((v) => !v)}>
          Spatial 이동
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setLit((v) => !v)}>
          Effects 전환
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-card bg-surface-2 p-4">
          <p className="text-xs font-semibold text-foreground">Spatial (위치 · 크기 — 오버슈트 허용)</p>
          {SPATIAL_ROWS.map((row) => (
            <div key={row.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">{row.label}</span>
                <span className="text-muted-foreground">{row.hint}</span>
              </div>
              <div className="relative h-8 rounded-full bg-surface-1 p-1">
                <m.div
                  className="h-6 w-14 rounded-full bg-primary-control shadow-sm"
                  animate={{ x: moved ? 140 : 0 }}
                  transition={reduce ? { duration: 0 } : springs[row.key]}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-3 rounded-card bg-surface-2 p-4">
          <p className="text-xs font-semibold text-foreground">Effects (색상 · 투명도 — 오버슈트 없음)</p>
          {EFFECTS_ROWS.map((row) => (
            <div key={row.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">{row.label}</span>
                <span className="text-muted-foreground">{row.hint}</span>
              </div>
              <m.div
                className="flex h-8 items-center justify-center rounded-control bg-primary-control text-xs font-semibold text-primary-control-text"
                animate={{ opacity: lit ? 1 : 0.25 }}
                transition={reduce ? { duration: 0 } : springs[row.key]}
              >
                {lit ? "강조됨" : "대기"}
              </m.div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
