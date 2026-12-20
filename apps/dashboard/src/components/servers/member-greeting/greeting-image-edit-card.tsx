"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import {
  GreetingConfig,
} from "@sirubot/utils/memberGreeting";
import { ImagePlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { GreetingImageEditor } from "./greeting-image-editor";
import { useGreetingSvg } from "./use-greeting-svg";

interface GreetingImageEditCardProps {
  heading: string;
  guildId: string;
  guildName: string | null;
  draft: GreetingConfig;
  saving: boolean;
  visible: boolean;
  onPatch: (next: GreetingConfig) => void;
}

export function GreetingImageEditCard({
  heading,
  guildId,
  guildName,
  draft,
  saving,
  visible,
  onPatch,
}: GreetingImageEditCardProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const { data: session } = useSession();
  const preview = useGreetingSvg({
    active: visible && !editorOpen && Boolean(draft.image),
    image: draft.image!,
    avatarSrc: session?.user?.image ?? null,
    guildName: guildName ?? "",
    paused: false,
  });

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setEditorOpen(true)}
        disabled={saving}
        aria-label={`${heading} 카드 이미지 편집`}
        className="group relative w-full max-w-xl overflow-hidden rounded-card bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
        style={{ aspectRatio: "1200 / 675" }}
      >
        {preview.src ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL rendered in the browser
          <img src={preview.src} alt="" className="size-full select-none object-cover" draggable={false} />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-sm font-medium text-muted-foreground">
            {preview.error ? "미리보기를 그리지 못했어요" : "미리보기를 그리는 중이에요"}
          </span>
        )}
        <span className="absolute inset-0 grid place-items-center bg-black/45 text-sm font-semibold text-white opacity-0 transition-opacity duration-fast group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:hidden">
          <span className="flex items-center gap-1.5">
            <ImagePlus size={16} aria-hidden />
            이미지 편집
          </span>
        </span>
      </button>
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        icon={<ImagePlus size={14} />}
        onClick={() => setEditorOpen(true)}
        disabled={saving}
      >
        이미지 편집
      </Button>
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-6xl overflow-y-auto sm:max-h-[90dvh] sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>{heading} 카드 이미지</DialogTitle>
          </DialogHeader>
          {draft.image && (
            <GreetingImageEditor
              guildId={guildId}
              guildName={guildName}
              config={draft}
              image={draft.image}
              saving={saving}
              active={visible && editorOpen}
              onPatch={onPatch}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
