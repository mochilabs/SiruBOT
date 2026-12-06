"use client";

import { Hash, ListChecks, Play } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { RoleSelect } from "@/components/discord/role-select";
import { Field } from "@/components/primitives/field";
import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";
import { useGuildChannels, useGuildRoles, useGuildSettings } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { FeatureSection, SettingsToggleRow } from "./feature-layout";
import { InstantSwitch } from "./instant-switch";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { InfoBox, RetryLink, WarningBox } from "./settings-shared";
import { useFieldToggle } from "./use-field-toggle";

const INPUT_MODE_OPTIONS: readonly (SegmentedOption<GuildSettings["textChannelMode"]> & { hint: string })[] = [
  { value: "play", label: "즉시 재생", icon: <Play size={16} aria-hidden />, hint: "입력한 곡의 첫 검색 결과를 바로 재생해요." },
  { value: "select", label: "선택 재생", icon: <ListChecks size={16} aria-hidden />, hint: "검색 결과 5개 중에서 골라 재생해요." },
];

const TEXT_CHANNEL_FIELD_ID = "channel-default-text";
const TEXT_CHANNEL_REQUIRED = "켜려면 기본 텍스트 채널을 골라 주세요.";

const NO_SELECTION = { value: "", label: "사용 안 함" };

interface ChannelForm {
  textChannelId: string | null;
  voiceChannelId: string | null;
  textChannelInputPlay: boolean;
  textChannelMode: GuildSettings["textChannelMode"];
  textChannelDeleteInput: boolean;
  djRoleId: string | null;
}

const toChannelForm = (settings: GuildSettings): ChannelForm => ({
  textChannelId: settings.textChannelId,
  voiceChannelId: settings.voiceChannelId,
  textChannelInputPlay: settings.textChannelInputPlay,
  textChannelMode: settings.textChannelMode,
  textChannelDeleteInput: settings.textChannelDeleteInput,
  djRoleId: settings.djRoleId,
});

function ChannelSettingsPanel({ guildId }: { guildId: string }) {
  const panel = useSettingsPanel(guildId, toChannelForm, "채널·권한 설정을 저장했어요.");
  const { patch, saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
  const { settings, save } = useGuildSettings(guildId);
  const {
    channels,
    error: channelsError,
    reload: reloadChannels,
  } = useGuildChannels(guildId, true);
  const {
    roles,
    error: rolesError,
    reload: reloadRoles,
  } = useGuildRoles(guildId, true);

  const listUnavailable = channels === null;
  const inputPlayOn = draft?.textChannelInputPlay ?? false;
  const inputPlayPendingEnable = inputPlayOn && !settings?.textChannelInputPlay;
  const textChannelBlocked = Boolean(draft?.textChannelInputPlay && !draft.textChannelId) && !(settings?.textChannelInputPlay && !settings.textChannelId);

  const inputPlayToggle = useFieldToggle<Partial<ChannelForm>>({
    key: "channels:inputPlay",
    label: "채팅 입력 재생",
    onCopy: "채팅 입력 재생을 켰어요.",
    offCopy: "채팅 입력 재생을 껐어요.",
    checked: inputPlayOn,
    locked: saving,
    current: { textChannelInputPlay: inputPlayOn },
    baseline: { textChannelInputPlay: baseline?.textChannelInputPlay ?? inputPlayOn },
    fields: (next) => ({ textChannelInputPlay: next }),
    commit: commitExternal,
    restore: restoreExternal,
    save,
    missing: () => (settings?.textChannelId ? null : TEXT_CHANNEL_REQUIRED),
    onMissing: () => {
      patch({ textChannelInputPlay: true });
      if (!draft?.textChannelId) document.getElementById(TEXT_CHANNEL_FIELD_ID)?.focus();
    },
  });
  const inputPlayBinding = {
    ...inputPlayToggle,
    onToggle: (next: boolean) => {
      if (!next && inputPlayPendingEnable) {
        patch({ textChannelInputPlay: false });
      } else {
        inputPlayToggle.onToggle(next);
      }
    },
  };

  const deletePanelOn = draft?.textChannelDeleteInput ?? false;
  const deletePanelToggle = useFieldToggle<Partial<ChannelForm>>({
    key: "channels:panelMode",
    label: "패널 모드",
    onCopy: "패널 모드를 켰어요.",
    offCopy: "패널 모드를 껐어요.",
    checked: deletePanelOn,
    locked: saving,
    current: { textChannelDeleteInput: deletePanelOn },
    baseline: { textChannelDeleteInput: baseline?.textChannelDeleteInput ?? deletePanelOn },
    fields: (next) => ({ textChannelDeleteInput: next }),
    commit: commitExternal,
    restore: restoreExternal,
    save,
  });

  return (
    <SettingsPanel
      panel={panel}
      icon={<Hash className="h-5 w-5" />}
      title="채널·권한 설정"
      description="기본 채널(명령어 허용), 채팅 입력 재생, DJ 역할을 관리해요."
      blockedReason={textChannelBlocked ? TEXT_CHANNEL_REQUIRED : undefined}
      notice={
        <InfoBox>
          <p>목록이 비어 있으면 새로고침해 주세요.</p>
        </InfoBox>
      }
    >
      {(form) => (
        <div className="flex flex-col gap-6">
          {(channelsError || rolesError) && (
            <WarningBox>
              일부 목록을 불러오지 못했어요. ({channelsError?.message ?? rolesError?.message}){" "}
              <RetryLink
                onRetry={() => {
                  reloadChannels();
                  reloadRoles();
                }}
              />
            </WarningBox>
          )}

          <FeatureSection title="기본 채널">
            <Field
              htmlFor={TEXT_CHANNEL_FIELD_ID}
              label="기본 텍스트 채널"
              description="설정하면 이 채널에서만 명령어를 쓸 수 있어요. 미설정이면 입력이 온 채널을 그대로 사용해요."
              error={textChannelBlocked ? TEXT_CHANNEL_REQUIRED : undefined}
            >
              <ChannelSelect
                id={TEXT_CHANNEL_FIELD_ID}
                channels={channels}
                types={CHANNEL_TYPE_GROUP.chat}
                noneLabel={NO_SELECTION.label}
                value={form.textChannelId ?? ""}
                onChange={(value: string) => patch({ textChannelId: value || null })}
                placeholder="사용 안 함"
                disabled={saving || listUnavailable}
              />
            </Field>

            <Field label="기본 음성 채널" htmlFor="channel-default-voice" description="/재생 커맨드로 자동 입장하는 채널이에요.">
              <ChannelSelect
                id="channel-default-voice"
                channels={channels}
                types={CHANNEL_TYPE_GROUP.voice}
                noneLabel={NO_SELECTION.label}
                value={form.voiceChannelId ?? ""}
                onChange={(value: string) => patch({ voiceChannelId: value || null })}
                placeholder="사용 안 함"
                disabled={saving || listUnavailable}
              />
            </Field>
          </FeatureSection>

          <FeatureSection title="채팅 입력 재생" action={<InstantSwitch binding={inputPlayBinding} aria-label="채팅 입력으로 재생" />}>
            <p className="text-sm text-muted-foreground">기본 텍스트 채널에 입력한 곡 제목·링크를 검색어로 재생해요. 기본 텍스트 채널을 지정하면 쓸 수 있어요.</p>
            {form.textChannelInputPlay && (
              <>
                <Field label="입력 동작" description={INPUT_MODE_OPTIONS.find((option) => option.value === form.textChannelMode)?.hint}>
                  <SegmentedControl
                    label="입력 동작"
                    value={form.textChannelMode}
                    options={INPUT_MODE_OPTIONS}
                    onChange={(value) => patch({ textChannelMode: value })}
                    disabled={saving}
                  />
                </Field>
                <SettingsToggleRow
                  title="패널 모드"
                  description="플레이어 패널을 메시지 1개로 고정하고, 입력한 메시지는 처리 후 지워요. 봇에게 메시지 관리 권한이 필요해요."
                  control={<InstantSwitch binding={deletePanelToggle} aria-label="패널 모드" />}
                />
              </>
            )}
          </FeatureSection>

          <FeatureSection title="DJ 역할">
            <Field
              htmlFor="channel-dj-role"
              label="DJ 역할"
              description="이 역할을 가진 멤버만 정지, 스킵, 볼륨 등 컨트롤 명령어를 쓸 수 있어요. 관리자는 항상 가능해요."
            >
              <RoleSelect
                id="channel-dj-role"
                roles={roles}
                noneLabel={NO_SELECTION.label}
                value={form.djRoleId ?? ""}
                onChange={(value: string) => patch({ djRoleId: value || null })}
                placeholder="사용 안 함"
                disabled={saving}
              />
            </Field>
          </FeatureSection>
        </div>
      )}
    </SettingsPanel>
  );
}

export function ChannelSettings({ guildId }: { guildId: string }) {
  return <ChannelSettingsPanel guildId={guildId} />;
}
