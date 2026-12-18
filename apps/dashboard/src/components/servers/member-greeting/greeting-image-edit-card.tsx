"use client";

import { useState } from "react";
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

  return (
    <div className="border-t border-border-subtle pt-5">
      <Button
        variant="secondary"
        size="sm"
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
