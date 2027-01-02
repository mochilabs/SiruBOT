"use client";

import type { Dispatch, SetStateAction } from "react";
import { isTransitionMode, TRANSITION_LABELS, TRANSITION_MODES, transitionFlags, transitionMode } from "@sirubot/utils/mixerTransition";

import { Field } from "@/components/primitives/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  type AdminGuildDetail,
  CHANNEL_DEFAULT_ITEMS,
  REPEAT_MODE_ITEMS,
  TTS_ANNOUNCE_ITEMS,
} from "@/lib/guild-settings-options";

export function GuildCountsSummary({ counts }: { counts: AdminGuildDetail["counts"] }) {
  const entries = [
    { label: "커스텀 명령어", value: `${counts.customCommands}개` },
    { label: "업로드 에셋", value: `${counts.assets}개` },
    { label: "티켓", value: `${counts.tickets}건` },
    { label: "소셜 알림", value: `${counts.socialSubscriptions}개` },
    { label: "AI 대화 채널", value: `${counts.chatHistoryChannels}개` },
    { label: "재생 기록", value: `${counts.history.toLocaleString("ko-KR")}건` },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 rounded-control bg-surface-2 p-3 text-xs sm:grid-cols-3">
      {entries.map((entry) => (
        <div key={entry.label}>
          <span className="text-muted-foreground">{entry.label}:</span>{" "}
          <span className="font-bold tabular-nums">{entry.value}</span>
        </div>
      ))}
    </div>
  );
}

interface EnumSelectFieldProps<T extends string> {
  label: string;
  items: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}

function EnumSelectField<T extends string>({ label, items, value, onChange }: EnumSelectFieldProps<T>) {
  return (
    <Field label={label}>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next as T);
        }}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export function GuildEditForm({
  current,
  saving,
  setDraft,
}: {
  current: AdminGuildDetail;
  saving: boolean;
  setDraft: Dispatch<SetStateAction<Partial<AdminGuildDetail>>>;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Slider
          label="기본 음악 볼륨"
          min={0}
          max={150}
          step={1}
          value={current.volume}
          showValue
          formatValue={(v) => `${v}%`}
          onChange={(v) => setDraft((prev) => ({ ...prev, volume: v }))}
        />
        <Slider
          label="읽어주는 목소리 볼륨"
          min={0}
          max={200}
          step={5}
          value={current.ttsVolume}
          showValue
          formatValue={(v) => `${v}%`}
          onChange={(v) => setDraft((prev) => ({ ...prev, ttsVolume: v }))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <EnumSelectField
          label="반복 모드"
          items={REPEAT_MODE_ITEMS}
          value={current.repeat}
          onChange={(repeat) => setDraft((prev) => ({ ...prev, repeat }))}
        />
        <EnumSelectField
          label="AI 채팅 기본값"
          items={CHANNEL_DEFAULT_ITEMS}
          value={current.aiEnabled ? "on" : "off"}
          onChange={(value) => setDraft((prev) => ({ ...prev, aiEnabled: value === "on" }))}
        />
        <EnumSelectField
          label="채팅 읽어주기 기본값"
          items={CHANNEL_DEFAULT_ITEMS}
          value={current.ttsEnabled ? "on" : "off"}
          onChange={(value) => setDraft((prev) => ({ ...prev, ttsEnabled: value === "on" }))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="커스텀 명령어 접두사">
          <Input
            value={current.customCommandPrefix}
            onChange={(e) => setDraft((prev) => ({ ...prev, customCommandPrefix: e.target.value }))}
            maxLength={5}
            className="font-mono"
          />
        </Field>

        <EnumSelectField
          label="임베드 복구 기본값"
          items={CHANNEL_DEFAULT_ITEMS}
          value={current.embedFixEnabled ? "on" : "off"}
          onChange={(value) => setDraft((prev) => ({ ...prev, embedFixEnabled: value === "on" }))}
        />

        <EnumSelectField
          label="음성 안내 방식"
          items={TTS_ANNOUNCE_ITEMS}
          value={current.ttsAnnounceMode}
          onChange={(ttsAnnounceMode) => setDraft((prev) => ({ ...prev, ttsAnnounceMode }))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="DJ 역할 ID (비우면 해제)">
          <Input
            value={current.djRoleId ?? ""}
            onChange={(e) => setDraft((prev) => ({ ...prev, djRoleId: e.target.value || null }))}
            placeholder="Discord 역할 Snowflake ID"
            className="font-mono text-xs"
          />
        </Field>
        <Field label="고정 패널 채널 ID">
          <Input
            value={current.panelChannelId ?? ""}
            onChange={(e) => setDraft((prev) => ({ ...prev, panelChannelId: e.target.value || null }))}
            placeholder="비워 두면 패널을 쓰지 않아요"
            className="font-mono text-xs"
          />
        </Field>
        <Field label="고정 음성 채널 ID">
          <Input
            value={current.voiceChannelId ?? ""}
            onChange={(e) => setDraft((prev) => ({ ...prev, voiceChannelId: e.target.value || null }))}
            placeholder="비우면 모든 음성 채널 허용"
            className="font-mono text-xs"
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-control bg-surface-2 p-3 sm:grid-cols-3">
        <Switch
          label="추천곡 자동재생"
          size="sm"
          checked={current.related}
          onChange={(checked) => setDraft((prev) => ({ ...prev, related: checked }))}
        />
        <Switch
          label="뮤직 컨트롤러 표시"
          size="sm"
          checked={current.enableController}
          onChange={(checked) => setDraft((prev) => ({ ...prev, enableController: checked }))}
        />
        <Switch
          label="무음 스킵"
          size="sm"
          checked={current.silenceSkip}
          onChange={(checked) => setDraft((prev) => ({ ...prev, silenceSkip: checked }))}
        />
        <Switch
          label="볼륨 정규화"
          size="sm"
          checked={current.normalizationEnabled}
          onChange={(checked) => setDraft((prev) => ({ ...prev, normalizationEnabled: checked }))}
        />
        <Switch
          label="페어큐 (FairQueue™)"
          size="sm"
          checked={current.fairQueueEnabled}
          onChange={(checked) => setDraft((prev) => ({ ...prev, fairQueueEnabled: checked }))}
        />
        <Switch
          label="임시 음성방(JTC)"
          size="sm"
          checked={current.jtcEnabled}
          onChange={(checked) => setDraft((prev) => ({ ...prev, jtcEnabled: checked }))}
        />
      </div>

      <Field label="곡 전환 방식">
        <Select
          value={transitionMode(current)}
          disabled={saving}
          onValueChange={(value) => {
            if (isTransitionMode(value)) {
              setDraft((prev) => ({ ...prev, ...transitionFlags(value) }));
            }
          }}
        >
          <SelectTrigger aria-label="곡 전환 방식">
            <SelectValue>{(value) => (isTransitionMode(value) ? TRANSITION_LABELS[value] : "끄기")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {TRANSITION_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {TRANSITION_LABELS[mode]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </>
  );
}
