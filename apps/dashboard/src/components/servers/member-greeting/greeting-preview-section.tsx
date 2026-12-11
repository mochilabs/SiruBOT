"use client";

import { Pause, Play, Redo2, Undo2 } from "lucide-react";

import { SectionLabel } from "@/components/primitives/section-label";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

import { CARD_H, CARD_W } from "./greeting-draw";

const EDITOR_SHORTCUTS = [
  { keys: ["Shift", "클릭"], label: "여러 개 선택" },
  { keys: ["Ctrl", "C", "V"], label: "복사, 붙여넣기" },
  { keys: ["Ctrl", "D"], label: "복제" },
  { keys: ["방향키"], label: "미세 이동, Shift는 10배" },
] as const;

export interface GreetingPreviewSectionProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  saving: boolean;
  preview: {
    src: string | null;
    error: boolean;
    animated: boolean;
    playing: boolean;
    autoPaused: boolean;
    timeMs: number;
    durationMs: number;
    onTogglePlay: () => void;
    onSeek: (timeMs: number) => void;
  };
  history: {
    canUndo: boolean;
    canRedo: boolean;
    onUndo: () => void;
    onRedo: () => void;
  };
  pointer: {
    onDown: (event: React.PointerEvent<HTMLCanvasElement>) => void;
    onMove: (event: React.PointerEvent<HTMLCanvasElement>) => void;
    onEnd: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  };
  snap: {
    enabled: boolean;
    onToggle: () => void;
  };
}

export function GreetingPreviewSection({
  canvasRef,
  saving,
  preview: { src: previewSrc, error: previewError, animated, playing, autoPaused, timeMs, durationMs, onTogglePlay, onSeek },
  history: { canUndo, canRedo, onUndo, onRedo },
  pointer: { onDown: onPointerDown, onMove: onPointerMove, onEnd: onPointerEnd },
  snap: { enabled: snapEnabled, onToggle: onToggleSnap },
}: GreetingPreviewSectionProps) {
  return (
    <div className="min-w-0 lg:col-start-1 lg:row-start-1">
      <div className="flex items-center justify-between gap-2 pb-1">
        <SectionLabel as="p">미리보기</SectionLabel>
        <div className="flex items-center gap-1">
          <Button
            variant="state-toggle"
            size="sm"
            active={snapEnabled}
            aria-pressed={snapEnabled}
            title="가이드선에 붙이기 (드래그 중 Alt를 누르면 잠시 꺼져요)"
            onClick={onToggleSnap}
            disabled={saving}
          >
            스냅
          </Button>
          <Button
            variant="icon"
            size="sm"
            icon={<Undo2 size={14} />}
            aria-label="실행취소"
            title="실행취소 (Ctrl+Z)"
            disabled={saving || !canUndo}
            onClick={onUndo}
          />
          <Button
            variant="icon"
            size="sm"
            icon={<Redo2 size={14} />}
            aria-label="다시실행"
            title="다시실행 (Ctrl+Shift+Z)"
            disabled={saving || !canRedo}
            onClick={onRedo}
          />
        </div>
      </div>
      <div
        className="relative mx-auto w-full overflow-hidden rounded-card bg-muted lg:max-w-[74.667dvh]"
        style={{ aspectRatio: "1200 / 675" }}
      >
        {previewSrc && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewSrc}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 size-full select-none"
          />
        )}
        {!previewSrc && (
          <p className="absolute inset-0 grid place-items-center text-sm font-medium text-muted-foreground/80">
            {previewError ? "미리보기를 그리지 못했어요" : "미리보기를 그리는 중이에요"}
          </p>
        )}
        <canvas
          ref={canvasRef}
          width={CARD_W}
          height={CARD_H}
          className="absolute inset-0 size-full cursor-crosshair touch-none"
          role="img"
          aria-label="인사 카드 미리보기, 레이어를 클릭해 선택하고 드래그로 옮겨요"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        />
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground max-sm:hidden" aria-label="편집 단축키">
        {EDITOR_SHORTCUTS.map(({ keys, label }) => (
          <li key={label} className="flex items-center gap-1.5">
            {keys.map((key) => (
              <kbd key={key} className="inline-flex h-5 items-center rounded-control-inner bg-muted px-1.5 text-2xs font-medium text-foreground">
                {key}
              </kbd>
            ))}
            {label}
          </li>
        ))}
      </ul>
      {animated && (
        <div className="flex items-center gap-3 pt-2">
          <Button
            variant="icon"
            size="sm"
            icon={playing ? <Pause size={14} /> : <Play size={14} />}
            aria-label={playing ? "미리보기 일시정지" : "미리보기 재생"}
            title={playing ? "일시정지" : "재생"}
            disabled={saving}
            onClick={onTogglePlay}
          />
          <Slider
            className="flex-1"
            value={Math.min(timeMs, durationMs)}
            min={0}
            max={durationMs}
            step={50}
            label="재생 위치"
            hideLabel
            showValue
            formatValue={(value) => `${(value / 1000).toFixed(1)}초 / ${(durationMs / 1000).toFixed(1)}초`}
            disabled={saving}
            onChange={onSeek}
          />
        </div>
      )}
      {animated && autoPaused && (
        <p className="pt-1 text-2xs text-muted-foreground/80">
          미리보기가 느려 재생을 멈췄어요. 레이어를 줄인 뒤 다시 재생해 주세요. 실제 저장된 카드는 서버에서 렌더링돼요.
        </p>
      )}
      {animated && (
        <p className="pt-1 text-2xs text-muted-foreground/80">
          움직이는 카드는 애니메이션 WebP로 보내요. 동작 줄이기를 켠 사용자에게는 정지 이미지로 보여요.
        </p>
      )}
      {previewError && previewSrc && (
        <p className="pt-1 text-2xs text-muted-foreground/80">
          최근 변경을 미리보기에 반영하지 못했어요. 저장된 카드는 서버가 그려요.
        </p>
      )}
    </div>
  );
}
