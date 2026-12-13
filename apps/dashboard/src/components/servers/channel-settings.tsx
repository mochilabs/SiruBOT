"use client";

import { useContext } from "react";
import { ArrowRight, ListChecks, Play } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { RoleSelect } from "@/components/discord/role-select";
import { Field } from "@/components/primitives/field";
import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { useGuildChannels, useGuildRoles } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { COMMAND_CHANNELS_TAB } from "./command-channels-settings";
import { FeatureSection } from "./feature-layout";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { RetryLink, SelectServerTab, WarningBox } from "./settings-shared";

const INPUT_MODE_OPTIONS: readonly (SegmentedOption<GuildSettings["panelInputMode"]> & { hint: string })[] = [
  { value: "play", label: "즉시 재생", icon: <Play size={16} aria-hidden />, hint: "입력한 곡의 첫 검색 결과를 바로 재생해요." },
  { value: "select", label: "선택 재생", icon: <ListChecks size={16} aria-hidden />, hint: "검색 결과 5개 중에서 골라 재생해요." },
];

const PANEL_CHANNEL_FIELD_ID = "channel-panel";

const NO_SELECTION = { value: "", label: "사용 안 함" };

interface ChannelForm {
  panelChannelId: string | null;
  voiceChannelId: string | null;
  panelInputMode: GuildSettings["panelInputMode"];
  djRoleId: string | null;
}

const toChannelForm = (settings: GuildSettings): ChannelForm => ({
  panelChannelId: settings.panelChannelId,
  voiceChannelId: settings.voiceChannelId,
  panelInputMode: settings.panelInputMode,
  djRoleId: settings.djRoleId,
});

function ChannelSettingsPanel({ guildId }: { guildId: string }) {
  const panel = useSettingsPanel(guildId, toChannelForm, "음악 채널·DJ 설정을 저장했어요.");
  const { patch, saving } = panel;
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
  const selectTab = useContext(SelectServerTab);

  const listUnavailable = channels === null;

  return (
    <SettingsPanel
      panel={panel}
      title="음악 채널·DJ"
      description="음악 고정 패널 채널, 기본 음성 채널, DJ 역할을 관리해요."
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

          <FeatureSection title="음악 패널">
            <Field
              htmlFor={PANEL_CHANNEL_FIELD_ID}
              label="고정 패널 채널"
              description="이 채널에 음악 패널이 고정되고, 곡 제목이나 링크를 보내면 바로 재생해요. 보낸 메시지는 지워지니 음악 전용 채널을 골라 주세요. 봇에게 메시지 관리 권한이 필요해요."
            >
              <ChannelSelect
                id={PANEL_CHANNEL_FIELD_ID}
                channels={channels}
                types={CHANNEL_TYPE_GROUP.chat}
                noneLabel={NO_SELECTION.label}
                value={form.panelChannelId ?? ""}
                onChange={(value: string) => patch({ panelChannelId: value || null })}
                placeholder="사용 안 함"
                disabled={saving || listUnavailable}
              />
            </Field>

            {form.panelChannelId && (
              <Field label="입력 동작" description={INPUT_MODE_OPTIONS.find((option) => option.value === form.panelInputMode)?.hint}>
                <SegmentedControl
                  label="입력 동작"
                  value={form.panelInputMode}
                  options={INPUT_MODE_OPTIONS}
                  onChange={(value) => patch({ panelInputMode: value })}
                  disabled={saving}
                />
              </Field>
            )}
          </FeatureSection>

          <FeatureSection title="기본 채널">
            <p className="text-sm text-muted-foreground">
              재생 알림은 패널 채널이 있으면 패널에, 없으면 명령어를 쓴 채널에 보내요. 명령어를 쓸 수 있는 채널은 명령어 채널에서 정해요.
            </p>
            {selectTab && (
              <Button variant="secondary" size="sm" className="self-start pointer-coarse:min-h-11" icon={<ArrowRight size={14} aria-hidden />} onClick={() => selectTab(COMMAND_CHANNELS_TAB)}>
                명령어 채널 열기
              </Button>
            )}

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

          <FeatureSection title="권한">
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
