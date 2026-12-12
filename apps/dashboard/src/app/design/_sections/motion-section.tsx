"use client";

import { useState } from "react";
import { m, useReducedMotion } from "framer-motion";

import { Collapse, NumberRoll, PopIn, Shake, StaggerItem, Swap } from "@/components/motion/primitives";
import { RevealGroup, RevealItem } from "@/components/motion/reveal";
import { TextSwap } from "@/components/motion/text-swap";
import { M3_SPRING } from "@/components/motion/tokens";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { SectionHeader, Showcase, ShowcaseRow } from "./shared";

const TRACKS = ["夜に駆ける", "Bling-Bang-Bang-Born", "アイドル", "唱", "怪獣の花唄"];
const STATUS_WORDS = ["대기 중", "재생 중", "일시정지", "다음 곡 준비"];
const QUEUE_ROWS = ["첫 번째 곡", "두 번째 곡", "세 번째 곡", "네 번째 곡", "다섯 번째 곡", "여섯 번째 곡"];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-6 border-t border-border-subtle pt-6 first:border-t-0 first:pt-0">
      <p className="text-xs font-semibold text-muted-foreground/70">{title}</p>
      {children}
    </div>
  );
}

function PopInDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        메뉴 {open ? "닫기" : "열기"}
      </Button>
      <PopIn show={open} origin="top" className="absolute left-0 top-full z-10 mt-2 w-44 rounded-menu border border-border-subtle bg-surface-2 p-1 shadow-lg">
        {["프로필", "설정", "로그아웃"].map((item) => (
          <div key={item} className="rounded-row px-3 py-2 text-sm text-foreground hover:bg-surface-3">
            {item}
          </div>
        ))}
      </PopIn>
    </div>
  );
}

function CollapseDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full max-w-md rounded-card bg-surface-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-card px-4 py-3 text-sm font-medium text-foreground"
      >
        고급 설정
        <span className="text-xs text-muted-foreground">{open ? "접기" : "펼치기"}</span>
      </button>
      <Collapse open={open}>
        <p className="px-4 pb-4 text-sm text-muted-foreground">
          높이는 공간 스프링으로 살짝 튀며 펼쳐지고, 내용은 효과 스프링으로 오버슈트 없이 나타나요.
        </p>
      </Collapse>
    </div>
  );
}

function SwapDemo() {
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(3);
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="flex items-center gap-3">
        <Button size="sm" variant="secondary" onClick={() => setIndex((i) => (i + 1) % STATUS_WORDS.length)}>
          상태 바꾸기
        </Button>
        <Swap swapKey={index} className="text-sm font-semibold text-foreground">
          {STATUS_WORDS[index]}
        </Swap>
      </div>
      <div className="flex items-center gap-3">
        <Button size="sm" variant="ghost" onClick={() => setCount((c) => Math.max(0, c - 1))} aria-label="줄이기">
          −
        </Button>
        <Swap swapKey={count} className="min-w-6 text-center text-lg font-bold tabular-nums text-foreground">
          {count}
        </Swap>
        <Button size="sm" variant="ghost" onClick={() => setCount((c) => c + 1)} aria-label="늘리기">
          +
        </Button>
      </div>
    </div>
  );
}

function StaggerDemo() {
  const [run, setRun] = useState(0);
  return (
    <div className="w-full max-w-md space-y-3">
      <Button size="sm" variant="secondary" onClick={() => setRun((r) => r + 1)}>
        다시 재생
      </Button>
      <ul key={run} className="space-y-1">
        {QUEUE_ROWS.map((row, i) => (
          <StaggerItem key={row} as="li" index={i} className="rounded-row bg-surface-2 px-3 py-2 text-sm text-foreground">
            {row}
          </StaggerItem>
        ))}
      </ul>
    </div>
  );
}

function NumberRollDemo() {
  const [value, setValue] = useState(1280);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <NumberRoll value={value} className="min-w-24 text-2xl font-bold text-foreground" />
      <Button size="sm" variant="secondary" onClick={() => setValue((v) => v + Math.round(Math.random() * 5000))}>
        늘리기
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setValue(0)}>
        0으로
      </Button>
    </div>
  );
}

function ShakeDemo() {
  const [value, setValue] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const submit = () => {
    const ok = value.trim().length >= 2;
    setError(!ok);
    if (!ok) setAttempt((a) => a + 1);
  };
  return (
    <div className="w-full max-w-sm space-y-2">
      <Shake trigger={attempt} className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="두 글자 이상"
          aria-invalid={error}
          aria-label="이름"
        />
        <Button size="sm" onClick={submit}>
          저장
        </Button>
      </Shake>
      <p className="text-xs text-muted-foreground">{error ? "두 글자 이상 입력해 주세요." : "비워 두고 저장해 보세요."}</p>
    </div>
  );
}

function TextSwapDemo() {
  const [index, setIndex] = useState(0);
  return (
    <div className="flex w-full max-w-md items-center gap-3">
      <Button size="sm" variant="secondary" onClick={() => setIndex((i) => (i + 1) % TRACKS.length)}>
        다음 곡
      </Button>
      <TextSwap text={TRACKS[index]} className="min-w-0 flex-1 text-sm font-medium text-foreground" />
    </div>
  );
}

function RevealDemo() {
  const [run, setRun] = useState(0);
  return (
    <div className="w-full space-y-3">
      <Button size="sm" variant="secondary" onClick={() => setRun((r) => r + 1)}>
        다시 재생
      </Button>
      <RevealGroup key={run} stagger={0.06} className="grid grid-cols-3 gap-2">
        {["출석", "재생", "랭킹"].map((label) => (
          <RevealItem key={label} className="rounded-card bg-surface-2 px-3 py-4 text-center text-sm font-medium text-foreground">
            {label}
          </RevealItem>
        ))}
      </RevealGroup>
    </div>
  );
}

export function MotionSection() {
  return (
    <section>
      <SectionHeader
        id="motion"
        title="Motion"
        description="M3 Expressive 토큰과 그 위에 만든 모션 primitives예요. 모두 '동작 줄이기' 설정을 따라요."
      />
      <Showcase>
        <div className="space-y-8">
          <Group title="토큰: M3 스프링 물리 (Spatial · Effects)">
            <M3PhysicsDemo />
          </Group>

          <Group title="등장과 퇴장">
            <ShowcaseRow label="PopIn (메뉴 · 팝오버, 자라나는 방향 지정)">
              <PopInDemo />
            </ShowcaseRow>
            <ShowcaseRow label="Collapse (자연 높이로 펼침)">
              <CollapseDemo />
            </ShowcaseRow>
          </Group>

          <Group title="내용 바꾸기">
            <ShowcaseRow label="Swap (같은 자리에서 교체)">
              <SwapDemo />
            </ShowcaseRow>
            <ShowcaseRow label="TextSwap (한 줄 글자, 말줄임 유지)">
              <TextSwapDemo />
            </ShowcaseRow>
            <ShowcaseRow label="NumberRoll (목표값을 넘지 않는 숫자)">
              <NumberRollDemo />
            </ShowcaseRow>
          </Group>

          <Group title="목록과 피드백">
            <ShowcaseRow label="StaggerItem (마운트 시 순차 등장, 8번째부터 지연 고정)">
              <StaggerDemo />
            </ShowcaseRow>
            <ShowcaseRow label="RevealGroup · RevealItem (화면에 들어올 때 순차 등장)">
              <RevealDemo />
            </ShowcaseRow>
            <ShowcaseRow label="Shake (거절된 입력)">
              <ShakeDemo />
            </ShowcaseRow>
          </Group>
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
