"use client";

import { useRef, useState } from "react";
import {
  type GreetingImage,
  PRESET_BACKGROUNDS,
} from "@sirubot/utils/memberGreeting";
import { ImagePlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { GreetingCollapsible } from "./greeting-collapsible";
import { PresetSwatch } from "./preset-swatch";
import { ACCEPTED_BACKGROUND_TYPES } from "./use-greeting-upload";

interface GreetingBackgroundSectionProps {
  background: GreetingImage["background"];
  saving: boolean;
  uploading: boolean;
  onSelectPreset: (presetId: string) => void;
  onUpload: (file: File | null) => Promise<void>;
  onReset: () => void;
}

export function GreetingBackgroundSection({
  background,
  saving,
  uploading,
  onSelectPreset,
  onUpload,
  onReset,
}: GreetingBackgroundSectionProps) {
  const backgroundFileInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const summary = background.dataUri
    ? "커스텀 이미지"
    : (PRESET_BACKGROUNDS.find((preset) => preset.id === background.presetId)?.name ?? "");

  return (
    <GreetingCollapsible title="배경" summary={summary} open={open} onOpenChange={setOpen}>
      <div
        className="flex flex-wrap gap-2"
        role="radiogroup"
        aria-label="카드 배경 프리셋"
      >
        {PRESET_BACKGROUNDS.map((preset) => {
          const selected =
            background.presetId === preset.id && !background.dataUri;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={saving}
              onClick={() => onSelectPreset(preset.id)}
              className={cn(
                "w-fit cursor-pointer rounded-control p-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected && "ring-2 ring-ring",
              )}
            >
              <PresetSwatch id={preset.id} />
              <span className="block pt-1 text-2xs font-medium text-foreground">
                {preset.name}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={backgroundFileInputRef}
          type="file"
          accept={ACCEPTED_BACKGROUND_TYPES}
          className="sr-only"
          onChange={(event) => {
            void onUpload(event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
        />
        <Button
          variant="secondary"
          size="sm"
          icon={<ImagePlus size={14} />}
          loading={uploading}
          onClick={() => backgroundFileInputRef.current?.click()}
          disabled={saving}
        >
          커스텀 배경 업로드
        </Button>
        {background.dataUri && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onReset}
            disabled={saving || uploading}
          >
            배경 초기화
          </Button>
        )}
      </div>
      <p className="px-3 text-sm text-muted-foreground">
        3MB 이하 PNG, JPEG, WebP는 JPEG(긴 변 1600px)로 변환해 저장해요. GIF는 최대 5초까지 움직이는 배경으로 쓸 수 있고, 용량이 크면 크기와 프레임을 줄여 저장해요.
      </p>
    </GreetingCollapsible>
  );
}
