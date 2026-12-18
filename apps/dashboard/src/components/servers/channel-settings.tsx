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
  { value: "play", label: "즉시 재생", icon: <Play size={16} aria-hidden />, hint: "첫 검색 결과 즉시 재생" },
  { value: "select", label: "선택 재생", icon: <ListChecks size={16} aria-hidden />, hint: "상위 5개 결과 중 선택" },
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
  const panel = useSettingsPanel(guildId, toChannelForm, "채널 권한 저장됨");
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
      title="채널 권한"
      description="음악 고정 패널, 기본 음성 채널, DJ 역할"
    >
      {(form) => (
        <div className="flex flex-col gap-6">
          {(channelsError || rolesError) && (
            <WarningBox>
              목록 불러오기 실패 ({channelsError?.message ?? rolesError?.message}){" "}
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
              description="곡 제목·링크 입력 시 즉시 재생 및 메시지 자동 삭제 (메시지 관리 권한 필요)"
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
              패널 미지정 시 명령어 채널에 재생 알림 표시
            </p>
            {selectTab && (
              <Button variant="secondary" size="sm" className="self-start pointer-coarse:min-h-11" icon={<ArrowRight size={14} aria-hidden />} onClick={() => selectTab(COMMAND_CHANNELS_TAB)}>
                명령어 채널 열기
              </Button>
            )}

            <Field label="기본 음성 채널" htmlFor="channel-default-voice" description="/재생 시 자동 입장할 음성 채널">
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
              description="정지·스킵·볼륨 제어 권한 역할 (관리자 항상 허용)"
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
