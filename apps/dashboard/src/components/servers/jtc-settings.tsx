"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { JTC_TEMPLATE_MAX_LENGTH, JTC_USER_LIMIT_RANGE } from "@sirubot/utils/guildSettingsContract";
import { Volume2 } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/components/ui/toast";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import { toApiError } from "@/lib/api-error";
import { notifyApiError } from "@/lib/notify";
import { withPending } from "@/lib/with-pending";
import type { GuildSettings } from "@/types/settings";

import { FeatureSection } from "./feature-layout";
import { useInstantToggle } from "./instant-switch";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { ChannelListError, InfoBox } from "./settings-shared";
interface JtcForm {
  jtcEnabled: boolean;
  jtcCategoryId: string | null;
  jtcMarkerChannelId: string | null;
  jtcTemplate: string;
  jtcUserLimit: number;
}

const toJtcForm = (settings: GuildSettings): JtcForm => ({
  jtcEnabled: settings.jtcEnabled,
  jtcCategoryId: settings.jtcCategoryId,
  jtcMarkerChannelId: settings.jtcMarkerChannelId,
  jtcTemplate: settings.jtcTemplate,
  jtcUserLimit: settings.jtcUserLimit,
});

const DEFAULT_MARKER_NAME = "🔊 임시방 만들기";
const CATEGORY_FIELD_ID = "jtc-category";
const PENDING_REASON = "켜려면 임시방을 만들 카테고리를 골라 주세요.";

function JtcSettingsPanel({ guildId }: { guildId: string }) {
  const toast = useToast();
  const panel = useSettingsPanel(guildId, toJtcForm, "임시 음성 설정을 저장했어요.");
  const { form: current, baseline, patch, commitExternal, restoreExternal, saving } = panel;
  const { settings, save: saveSettings } = useGuildSettings(guildId);
  const {
    channels,
    error: channelsError,
    reload: reloadChannels,
  } = useGuildChannels(guildId, true);
  const [setupLoading, setSetupLoading] = useState(false);
  const [markerNameDraft, setMarkerNameDraft] = useState<string | null>(null);

  const runJtcSetup = useCallback(
    async (categoryId: string, markerChannelName?: string) => {
      const trimmedName = markerChannelName?.trim() || undefined;
      await withPending(setSetupLoading, async () => {
        try {
          const res = await fetch(`/api/servers/${guildId}/jtc/setup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              categoryId,
              ...(trimmedName ? { markerChannelName: trimmedName } : {}),
            }),
          });
          if (!res.ok)
            throw await toApiError(res, "마커 채널을 준비하지 못했어요.");
          const data = (await res.json()) as {
            categoryId: string;
            markerChannelId: string;
          };
          commitExternal({
            jtcCategoryId: data.categoryId,
            jtcMarkerChannelId: data.markerChannelId,
          });
          setMarkerNameDraft(null);
          void reloadChannels();
          toast.success(
            "마커 채널을 준비했어요.",
            trimmedName
              ? `해당 카테고리에 '${trimmedName}' 채널이 준비되었어요.`
              : "해당 카테고리에 '🔊 임시방 만들기' 채널이 생기거나 옮겨졌어요.",
          );
        } catch (err) {
          notifyApiError(err, "마커 채널을 준비하지 못했어요.");
        }
      });
    },
    [guildId, commitExternal, reloadChannels, toast],
  );

  const markerReady = Boolean(current?.jtcMarkerChannelId);
  const waitingForMarker = Boolean(current?.jtcEnabled) && !markerReady;

  useEffect(() => {
    if (waitingForMarker) document.getElementById(CATEGORY_FIELD_ID)?.focus();
  }, [waitingForMarker]);

  const rollbackRef = useRef<{ form: boolean; baseline: boolean }>({ form: false, baseline: false });

  const enabledToggle = useInstantToggle<GuildSettings>({
    key: "jtc",
    label: "임시 음성 채널",
    checked: current?.jtcEnabled ?? false,
    locked: saving,
    onCopy: "임시 음성 채널을 켰어요.",
    offCopy: "임시 음성 채널을 껐어요.",
    missing: () => (markerReady ? null : PENDING_REASON),
    onMissing: () => patch({ jtcEnabled: true }),
    onOptimistic: (next) => {
      rollbackRef.current = { form: current?.jtcEnabled ?? false, baseline: baseline?.jtcEnabled ?? false };
      commitExternal({ jtcEnabled: next });
    },
    write: (next) => saveSettings({ jtcEnabled: next }),
    onRollback: () => restoreExternal({ jtcEnabled: rollbackRef.current.form }, { jtcEnabled: rollbackRef.current.baseline }),
  });
  const toggle = {
    ...enabledToggle,
    onToggle: (next: boolean) => {
      if (!next && !settings?.jtcEnabled) patch({ jtcEnabled: false });
      else enabledToggle.onToggle(next);
    },
  };

  return (
    <SettingsPanel
      panel={panel}
      toggle={toggle}
      enabled={current?.jtcEnabled}
      blockedReason={waitingForMarker ? PENDING_REASON : undefined}
      icon={<Volume2 className="h-5 w-5" />}
      title="임시 음성 채널 (JTC)"
      description="마커 채널에 들어가면 방장 이름으로 개인 음성방을 만들어 줘요."
      notice={
        <InfoBox>
          <p>비어 있는 임시방은 잠시 뒤 자동으로 정리돼요.</p>
        </InfoBox>
      }
    >
      {(form) => {
        const currentMarkerName = channels?.find((channel) => channel.id === form.jtcMarkerChannelId)?.name;
        const busy = saving || setupLoading;
        const draftPending = markerNameDraft !== null && markerNameDraft.trim() !== (currentMarkerName ?? "");
        const markerName = currentMarkerName ?? form.jtcMarkerChannelId;
        const markerNameInput = markerNameDraft ?? currentMarkerName ?? DEFAULT_MARKER_NAME;
        const templatePreview = (form.jtcTemplate.trim() || "{user}의 방").replaceAll("{user}", "철수");
        return (
          <div className="flex flex-col gap-6">
            {channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}

            <FeatureSection title="만드는 곳">
              <Field
                htmlFor={CATEGORY_FIELD_ID}
                label="생성 위치 (카테고리)"
                description="선택하면 해당 카테고리에 마커 채널이 만들어지거나 옮겨져요. (채널 관리 권한이 필요해요)"
                error={waitingForMarker ? "카테고리를 골라 마커 채널을 만들어 주세요." : undefined}
              >
                <ChannelSelect
                  id={CATEGORY_FIELD_ID}
                  channels={channels}
                  types={CHANNEL_TYPE_GROUP.category}
                  groupByCategory={false}
                  value={form.jtcCategoryId ?? ""}
                  onChange={(value: string) => void runJtcSetup(value, markerNameDraft ?? undefined)}
                  placeholder="카테고리 선택"
                  disabled={busy}
                />
              </Field>
              {form.jtcCategoryId && (
                <Field
                  htmlFor="jtc-marker-name"
                  label="마커 채널 이름"
                  description={draftPending ? "아직 적용되지 않았어요. '이름 적용'을 눌러야 채널 이름이 바뀌어요." : "멤버가 들어와서 임시방을 만드는 기준 음성 채널의 이름이에요."}
                >
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id="jtc-marker-name"
                      value={markerNameInput}
                      onChange={(e) => setMarkerNameDraft(e.target.value)}
                      maxLength={100}
                      placeholder={DEFAULT_MARKER_NAME}
                      disabled={busy}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="shrink-0"
                      loading={setupLoading}
                      disabled={busy || !markerNameInput.trim() || markerNameInput.trim() === currentMarkerName}
                      onClick={() => void runJtcSetup(form.jtcCategoryId!, markerNameInput)}
                    >
                      이름 적용
                    </Button>
                  </div>
                </Field>
              )}
              {form.jtcMarkerChannelId && (
                <InfoBox>
                  <p>
                    마커 채널: <span className="font-semibold text-foreground">{markerName}</span>
                  </p>
                </InfoBox>
              )}
            </FeatureSection>

            <FeatureSection title="방 설정">
              <Field htmlFor="jtc-template" label="방 이름 템플릿" description="{user}는 들어온 멤버의 이름으로 바뀌어요.">
                <Input
                  id="jtc-template"
                  type="text"
                  value={form.jtcTemplate}
                  maxLength={JTC_TEMPLATE_MAX_LENGTH}
                  disabled={busy}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => patch({ jtcTemplate: e.target.value })}
                  placeholder="{user}의 방"
                />
                <p className="pt-1 text-xs text-muted-foreground">
                  예시: <span className="font-semibold text-foreground">{templatePreview}</span>
                </p>
              </Field>
              <Field label="인원 제한">
                <Slider
                  hideLabel
                  value={form.jtcUserLimit}
                  onChange={(value: number) => patch({ jtcUserLimit: value })}
                  min={0}
                  max={JTC_USER_LIMIT_RANGE.max}
                  label="임시방 인원 제한"
                  formatValue={(v) => (v === 0 ? "제한 없음" : `${v}명`)}
                  disabled={busy}
                />
              </Field>
            </FeatureSection>
          </div>
        );
      }}
    </SettingsPanel>
  );
}

export function JtcSettings({ guildId }: { guildId: string }) {
  return <JtcSettingsPanel guildId={guildId} />;
}
