"use client";

import { type ReactNode, useRef } from "react";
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
import { GreetingTemplateField } from "./greeting-template-field";
import { GreetingTestPanel } from "./greeting-test-panel";

const DEFAULT_ACCENT_COLOR_HEX = "#ffdaff";

export const GREETING_CHANNEL_REASON = "켜려면 메시지 채널을 골라 주세요.";

const LAYOUT_OPTIONS: readonly { value: GreetingLayout; label: string }[] = GREETING_LAYOUTS.map((layout) => ({
  value: layout,
  label: layout === "container" ? "컨테이너" : "컴포넌트 목록",
}));

const LAYOUT_DESCRIPTIONS: Record<GreetingLayout, string> = {
  container: "컨테이너는 본문과 이미지를 강조색 테두리로 묶어요.",
  components: "컴포넌트 목록은 본문과 이미지를 테두리 없이 이어서 보여줘요.",
};

export const GREETING_META: Record<
  GreetingCardKind,
  { heading: string; label: string; description: string; switchLabel: string; channelDescription: string }
> = {
  welcome: {
    heading: "환영",
    label: "환영 메시지",
    description: "멤버가 이 서버에 입장할 때 보내는 메시지예요.",
    switchLabel: "환영 메시지 보내기",
    channelDescription: "환영 메시지를 보낼 텍스트 채널이에요.",
  },
  goodbye: {
    heading: "작별",
    label: "작별 메시지",
    description: "멤버가 이 서버에서 퇴장할 때 보내는 메시지예요.",
    switchLabel: "작별 메시지 보내기",
    channelDescription: "작별 메시지를 보낼 텍스트 채널이에요.",
  },
  birthday: {
    heading: "생일 축하",
    label: "생일 축하",
    description: "같은 날 생일이 여럿이면 카드 한 장에 모아요.",
    switchLabel: "생일 축하 보내기",
    channelDescription: "생일 축하를 보낼 텍스트 채널이에요.",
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
  enabled: (label) => ({ on: `${label}를 켰어요.`, off: `${label}를 껐어요.` }),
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
    withIntro?: boolean;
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
  layout: { withEnabledRow = false, withIntro = true } = {},
  test: { pending: testPending, result: testResult, onTest } = {},
  children,
}: GreetingSectionProps) {
  const meta = GREETING_META[kind];
  const toggleOptions = { kind, draft, saved, locked: saving, writer, onPatch };
  const enabledToggle = useGreetingToggle({ ...toggleOptions, field: "enabled" });
  const imageToggle = useGreetingToggle({ ...toggleOptions, field: "useImage" });

  const testReady = saved.enabled && saved.channelId !== null;
  const waitingForChannel = isGreetingChannelMissing(draft, saved);

  return (
    <section aria-label={`${meta.heading} 인사 설정`} className="flex min-w-0 flex-col gap-6">
      {!withEnabledRow && withIntro && <p className="min-w-0 text-xs text-muted-foreground sm:text-sm">{meta.description}</p>}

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
          description={meta.channelDescription}
          error={waitingForChannel ? "메시지 채널을 골라 주세요." : undefined}
        >
          <ChannelSelect
            id={`greeting-channel-${kind}`}
            channels={channels}
            noneLabel="채널 지정 안 함"
            value={draft.channelId ?? ""}
            onChange={(value) => onPatch({ ...draft, channelId: value === "" ? null : value })}
            placeholder="채널을 선택해 주세요"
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
            onPatch={onPatch}
          />
        ) : (
          <p className="text-sm text-muted-foreground">카드 이미지를 끄면 문구만 보내요.</p>
        )}
      </FeatureSection>

      {onTest && (
        <FeatureSection title="테스트">
          <GreetingTestPanel ready={testReady} pending={testPending ?? false} result={testResult ?? null} onTest={onTest} />
        </FeatureSection>
      )}

      {children}

      <FeatureAdvanced>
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
            description={`컨테이너 왼쪽 선에 들어가는 색이에요. 봇 기본색을 되돌리면 ${DEFAULT_ACCENT_COLOR_HEX}을 써요.`}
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

        <div>
          <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={onReset} disabled={saving}>
            기본값으로 초기화
          </Button>
        </div>
      </FeatureAdvanced>
    </section>
  );
}
