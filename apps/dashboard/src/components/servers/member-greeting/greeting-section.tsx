"use client";

import { type ReactNode, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { DEFAULT_CARD_CONFIGS, type GreetingCardKind } from "@sirubot/utils/birthdayCelebration";
import { GREETING_LAYOUTS, type GreetingConfig, type GreetingLayout } from "@sirubot/utils/memberGreeting";
import { RotateCcw } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { Field } from "@/components/primitives/field";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { COLOR_PRESETS, ColorPicker } from "@/components/ui/color-picker";
import type { GreetingToggleField } from "@/hooks/use-member-greeting";
import type { DiscordChannelSummary } from "@/types/discord";
import type { GreetingTestResult } from "@/types/member-greeting";

import { FeatureAdvanced, FeatureSection, SettingsToggleRow } from "../feature-layout";
import { InstantSwitch, type InstantToggleBinding, useInstantToggle } from "../instant-switch";

import { GreetingImageEditCard } from "./greeting-image-edit-card";
import { GreetingMessageMockup } from "./greeting-message-mockup";
import { GreetingTemplateField } from "./greeting-template-field";
import { GreetingTestPanel } from "./greeting-test-panel";
import { useGreetingSvg } from "./use-greeting-svg";

const DEFAULT_ACCENT_COLOR_HEX = "#ffdaff";

export const GREETING_CHANNEL_REASON = "켜려면 메시지 채널을 골라 주세요.";

const LAYOUT_OPTIONS: readonly { value: GreetingLayout; label: string }[] = GREETING_LAYOUTS.map((layout) => ({
  value: layout,
  label: layout === "container" ? "컨테이너" : "컴포넌트 목록",
}));

const LAYOUT_DESCRIPTIONS: Record<GreetingLayout, string> = {
  container: "본문과 이미지를 강조색 테두리로 묶어요.",
  components: "본문과 이미지를 테두리 없이 이어서 보여요.",
};

export const GREETING_META: Record<
  GreetingCardKind,
  { heading: string; label: string; description: string; switchLabel: string }
> = {
  welcome: {
    heading: "환영",
    label: "환영 메시지",
    description: "멤버가 이 서버에 입장할 때 보내는 메시지예요.",
    switchLabel: "환영 메시지 보내기",
  },
  goodbye: {
    heading: "작별",
    label: "작별 메시지",
    description: "멤버가 이 서버에서 퇴장할 때 보내는 메시지예요.",
    switchLabel: "작별 메시지 보내기",
  },
  birthday: {
    heading: "생일 축하",
    label: "생일 축하",
    description: "같은 날 생일이 여럿이면 카드 한 장에 모아요.",
    switchLabel: "생일 축하 보내기",
  },
};

export interface GreetingFieldWriter {
  commit: (field: GreetingToggleField, value: boolean) => Promise<unknown>;
  preview: (fields: Partial<GreetingConfig>) => void;
}

interface GreetingToggleOptions {
  kind: GreetingCardKind;
  field: GreetingToggleField;
  draft: GreetingConfig;
  saved: GreetingConfig;
  locked: boolean;
  writer: GreetingFieldWriter;
  onPatch: (next: GreetingConfig) => void;
}

const TOGGLE_COPY: Record<GreetingToggleField, (label: string) => { on: string; off: string }> = {
  enabled: (label) => ({ on: `${label}을(를) 켰어요.`, off: `${label}을(를) 껐어요.` }),
  useImage: (label) => ({ on: `${label} 카드 이미지를 켰어요.`, off: `${label} 카드 이미지를 껐어요.` }),
};

export function isGreetingEnablePending(draft: GreetingConfig, saved: GreetingConfig): boolean {
  return draft.enabled && !saved.enabled;
}

export function isGreetingChannelMissing(draft: GreetingConfig, saved: GreetingConfig): boolean {
  return draft.enabled && !draft.channelId && !(saved.enabled && !saved.channelId);
}

export function useGreetingToggle({ kind, field, draft, saved, locked, writer, onPatch }: GreetingToggleOptions): InstantToggleBinding {
  const label = GREETING_META[kind].label;
  const copy = TOGGLE_COPY[field](label);
  const defaultImage = DEFAULT_CARD_CONFIGS[kind].image;
  const prevImageRef = useRef<GreetingConfig["image"]>(draft.image);
  const instant = useInstantToggle<unknown>({
    key: `greeting:${kind}:${field}`,
    label: field === "enabled" ? label : `${label} 카드 이미지`,
    checked: draft[field],
    locked,
    onCopy: copy.on,
    offCopy: copy.off,
    missing: () => (field === "enabled" && !saved.channelId ? GREETING_CHANNEL_REASON : null),
    onMissing: () => {
      onPatch({ ...draft, enabled: true });
      if (!draft.channelId) document.getElementById(`greeting-channel-${kind}`)?.focus();
    },
    onOptimistic: (next) => {
      if (field === "useImage") prevImageRef.current = draft.image;
      writer.preview(field === "useImage" && next && !draft.image ? { useImage: true, image: defaultImage } : { [field]: next });
    },
    write: (next) => writer.commit(field, next),
    onRollback: (previous) => writer.preview(field === "useImage" ? { useImage: previous, image: prevImageRef.current } : { [field]: previous }),
  });

  return {
    ...instant,
    onToggle: (next) => {
      if (field === "enabled" && !next && isGreetingEnablePending(draft, saved)) onPatch({ ...draft, enabled: false });
      else instant.onToggle(next);
    },
  };
}

export interface GreetingSectionProps {
  guild: {
    id: string;
    name: string | null;
    visible: boolean;
    channels: DiscordChannelSummary[] | null;
  };
  config: {
    kind: GreetingCardKind;
    draft: GreetingConfig;
    saved: GreetingConfig;
    saving: boolean;
    writer: GreetingFieldWriter;
    onPatch: (next: GreetingConfig) => void;
    onReset: () => void;
  };
  layout?: {
    withEnabledRow?: boolean;
  };
  test?: {
    pending?: boolean;
    result?: GreetingTestResult | null;
    onTest?: () => Promise<void>;
  };
  children?: ReactNode;
}

export function GreetingSection({
  guild: { id: guildId, name: guildName, visible, channels },
  config: { kind, draft, saved, saving, writer, onPatch, onReset },
  layout: { withEnabledRow = false } = {},
  test: { pending: testPending, result: testResult, onTest } = {},
  children,
}: GreetingSectionProps) {
  const meta = GREETING_META[kind];
  const toggleOptions = { kind, draft, saved, locked: saving, writer, onPatch };
  const enabledToggle = useGreetingToggle({ ...toggleOptions, field: "enabled" });
  const imageToggle = useGreetingToggle({ ...toggleOptions, field: "useImage" });

  const { data: session } = useSession();
  const avatarSrc = session?.user?.image ?? null;
  const [editorOpen, setEditorOpen] = useState(false);
  const withCard = draft.useImage && draft.image !== null;
  // One render feeds both the card section and the Discord mockup; the editor draws its own while open.
  const cardPreview = useGreetingSvg({
    active: visible && withCard && !editorOpen,
    // Default configs always ship a card image; it only stands in while the card is off (the hook stays idle then).
    image: (draft.image ?? DEFAULT_CARD_CONFIGS[kind].image)!,
    avatarSrc,
    guildName: guildName ?? "",
    paused: false,
  });

  const testReady = saved.enabled && saved.channelId !== null;
  const waitingForChannel = isGreetingChannelMissing(draft, saved);

  return (
    <section aria-label={`${meta.heading} 인사 설정`} className="flex min-w-0 flex-col gap-6">

      <FeatureSection title={withEnabledRow ? "기본" : "보낼 곳"}>
        {withEnabledRow && (
          <SettingsToggleRow
            title={meta.switchLabel}
            description={meta.description}
            control={<InstantSwitch binding={enabledToggle} aria-label={meta.switchLabel} />}
          />
        )}
        <Field
          htmlFor={`greeting-channel-${kind}`}
          label="메시지 채널"
          error={waitingForChannel ? "켜려면 메시지 채널을 골라 주세요." : undefined}
        >
          <ChannelSelect
            id={`greeting-channel-${kind}`}
            channels={channels}
            noneLabel="채널 지정 안 함"
            value={draft.channelId ?? ""}
            onChange={(value) => onPatch({ ...draft, channelId: value === "" ? null : value })}
            placeholder="채널 선택"
            disabled={saving}
          />
        </Field>
      </FeatureSection>

      <FeatureSection title="문구">
        <GreetingTemplateField kind={kind} value={draft.template} disabled={saving} onChange={(template) => onPatch({ ...draft, template })} />
      </FeatureSection>

      <FeatureSection title="카드 이미지" action={<InstantSwitch binding={imageToggle} aria-label={`${meta.heading} 카드 이미지 사용`} />}>
        {draft.useImage && draft.image ? (
          <GreetingImageEditCard
            heading={meta.heading}
            guildId={guildId}
            guildName={guildName}
            draft={draft}
            saving={saving}
            visible={visible}
            preview={cardPreview}
            editorOpen={editorOpen}
            onEditorOpenChange={setEditorOpen}
            onPatch={onPatch}
          />
        ) : null}
      </FeatureSection>

      <FeatureSection title="메시지 모양">
        <Field label="메시지 레이아웃" description={LAYOUT_DESCRIPTIONS[draft.layout]}>
          <SegmentedControl
            label="메시지 레이아웃"
            value={draft.layout}
            options={LAYOUT_OPTIONS}
            disabled={saving}
            onChange={(layout) => onPatch({ ...draft, layout })}
          />
        </Field>

        {draft.layout === "container" && (
          <Field
            label="강조색"
            description="컨테이너 왼쪽 테두리 색"
          >
            <ColorPicker
              value={draft.accentColor ?? DEFAULT_ACCENT_COLOR_HEX}
              label="강조색"
              disabled={saving}
              presets={[DEFAULT_ACCENT_COLOR_HEX, ...COLOR_PRESETS]}
              onChange={(color) => onPatch({ ...draft, accentColor: color })}
            />
            {draft.accentColor !== null && (
              <div className="pt-1">
                <Button variant="ghost" size="sm" disabled={saving} onClick={() => onPatch({ ...draft, accentColor: null })}>
                  봇 기본색 사용
                </Button>
              </div>
            )}
          </Field>
        )}
      </FeatureSection>

      {onTest && (
        <FeatureSection title="테스트">
          <GreetingMessageMockup
            kind={kind}
            config={draft}
            guildName={guildName ?? ""}
            defaultAccent={DEFAULT_ACCENT_COLOR_HEX}
            cardSrc={cardPreview.src}
            avatarSrc={avatarSrc}
            disabled={saving}
            onTemplateChange={(template) => onPatch({ ...draft, template })}
            onEditCard={() => setEditorOpen(true)}
          />
          <GreetingTestPanel ready={testReady} pending={testPending ?? false} result={testResult ?? null} onTest={onTest} />
        </FeatureSection>
      )}

      {children}

      <FeatureAdvanced>
        <div>
          <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={onReset} disabled={saving}>
            기본값으로 초기화
          </Button>
        </div>
      </FeatureAdvanced>
    </section>
  );
}
