"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { JTC_TEMPLATE_MAX_LENGTH, JTC_USER_LIMIT_RANGE } from "@sirubot/utils/guildSettingsContract";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/components/ui/toast";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import { toApiError } from "@/lib/api-error";
import { GUILD_SETTINGS_DEFAULTS } from "@/lib/guild-settings-defaults";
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
const PENDING_REASON = "카테고리 선택 필요";

function JtcSettingsPanel({ guildId }: { guildId: string }) {
  const toast = useToast();
  const panel = useSettingsPanel(guildId, toJtcForm, "임시 음성 설정 저장됨");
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
            throw await toApiError(res, "마커 채널 준비 실패");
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
            "마커 채널 준비됨",
            trimmedName ? `'${trimmedName}'` : "'🔊 임시방 만들기'",
          );
        } catch (err) {
          notifyApiError(err, "마커 채널 준비 실패");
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
    onCopy: "임시 음성 채널 켜짐",
    offCopy: "임시 음성 채널 꺼짐",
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
      title="임시 음성"
      description="마커 채널 입장 시 개인 음성 채널 자동 생성"
      notice={
        <InfoBox>
          <p>빈 임시 채널 자동 삭제</p>
        </InfoBox>
      }
    >
      {(form) => {
        const currentMarkerName = channels?.find((channel) => channel.id === form.jtcMarkerChannelId)?.name;
        const busy = saving || setupLoading;
        const draftPending = markerNameDraft !== null && markerNameDraft.trim() !== (currentMarkerName ?? "");
        const markerNameInput = markerNameDraft ?? currentMarkerName ?? DEFAULT_MARKER_NAME;
        const templatePreview = (form.jtcTemplate.trim() || "{user}의 방").replaceAll("{user}", "철수");
        return (
          <div className="flex flex-col gap-6">
            {channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}

            <FeatureSection title="만드는 곳">
              <Field
                htmlFor={CATEGORY_FIELD_ID}
                label="생성 위치 (카테고리)"
                description="선택 카테고리에 마커 채널 생성·이동 (채널 관리 권한 필요)"
                error={waitingForMarker ? PENDING_REASON : undefined}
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
                  description={draftPending ? "미적용 변경 사항" : undefined}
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
            </FeatureSection>

            <FeatureSection title="방 설정">
              <Field htmlFor="jtc-template" label="방 이름 템플릿" description="{user} → 입장한 멤버 이름">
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
              <Slider
                label="인원 제한"
                value={form.jtcUserLimit}
                onChange={(value: number) => patch({ jtcUserLimit: value })}
                min={0}
                max={JTC_USER_LIMIT_RANGE.max}
                resetValue={GUILD_SETTINGS_DEFAULTS.jtcUserLimit}
                formatValue={(v) => (v === 0 ? "제한 없음" : `${v}명`)}
                disabled={busy}
              />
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
