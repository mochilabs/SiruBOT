"use client";

import {
  CROSSFADE_MS_RANGE,
  MUSIC_VOLUME_RANGE,
  SPONSORBLOCK_SEGMENTS,
  type SponsorBlockSegment,
  TTS_DUCK_LEVEL_RANGE,
  TTS_VOLUME_RANGE,
} from "@sirubot/utils/guildSettingsContract";
import { TRANSITION_LABELS, TRANSITION_MODES, transitionFlags, type TransitionMode, transitionMode } from "@sirubot/utils/mixerTransition";
import { CircleDollarSign, Eye, FastForward, Film, Megaphone, MessageCircle, Music2, Repeat, Repeat1, Repeat2, SkipForward } from "lucide-react";

import { Field } from "@/components/primitives/field";
import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";
import {
  type SearchableOption,
  SearchableSelect,
} from "@/components/servers/searchable-select";
import { Slider } from "@/components/ui/slider";
import { useGuildSettings } from "@/hooks/use-guild-settings";
import { GUILD_SETTINGS_DEFAULTS } from "@/lib/guild-settings-defaults";
import { TTS_ANNOUNCE_ITEMS } from "@/lib/guild-settings-options";
import type { GuildSettings } from "@/types/settings";

import { FeatureAdvanced, FeatureSection, SettingsToggleRow } from "./feature-layout";
import { InstantSwitch } from "./instant-switch";
import { MixerInfoTip } from "./mixer-info";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { InfoBox } from "./settings-shared";
import { useFieldToggle } from "./use-field-toggle";

const REPEAT_OPTIONS: readonly SegmentedOption<GuildSettings["repeat"]>[] = [
  { value: "off", label: "반복 없음", icon: <Repeat size={16} aria-hidden /> },
  { value: "track", label: "한 곡", icon: <Repeat1 size={16} aria-hidden /> },
  { value: "queue", label: "전체", icon: <Repeat2 size={16} aria-hidden /> },
];

const TRANSITION_OPTIONS: readonly SegmentedOption<TransitionMode>[] = TRANSITION_MODES.map((value) => ({ value, label: TRANSITION_LABELS[value] }));

const TRANSITION_HINTS: Record<TransitionMode, string> = {
  off: "겹침 없이 순차 재생",
  crossfade: "지정 길이만큼 겹쳐 전환",
  automix: "곡 분석 기반 자동 전환",
};

const SEGMENT_OPTIONS_META: Record<
  SponsorBlockSegment,
  { label: string; icon: React.ReactNode }
> = {
  sponsor: {
    label: "스폰서",
    icon: <CircleDollarSign size={16} aria-hidden />,
  },
  selfpromo: { label: "자기 홍보", icon: <Megaphone size={16} aria-hidden /> },
  interaction: {
    label: "상호작용",
    icon: <MessageCircle size={16} aria-hidden />,
  },
  intro: { label: "인트로", icon: <Film size={16} aria-hidden /> },
  outro: { label: "아웃트로", icon: <SkipForward size={16} aria-hidden /> },
  preview: { label: "미리보기", icon: <Eye size={16} aria-hidden /> },
  music_offtopic: {
    label: "음악 외 구간",
    icon: <Music2 size={16} aria-hidden />,
  },
  filler: { label: "필러", icon: <FastForward size={16} aria-hidden /> },
};

const SEGMENT_OPTIONS: SearchableOption[] = SPONSORBLOCK_SEGMENTS.map(
  (segment) => ({ value: segment, ...SEGMENT_OPTIONS_META[segment] }),
);

const ANNOUNCE_MODE_OPTIONS: readonly (SegmentedOption<GuildSettings["ttsAnnounceMode"]> & { hint: string })[] = TTS_ANNOUNCE_ITEMS;

interface MusicForm {
  repeat: GuildSettings["repeat"];
  related: boolean;
  enableController: boolean;
  sponsorBlockSegments: GuildSettings["sponsorBlockSegments"];
  volume: number;
  ttsVolume: number;
  ttsDuckLevel: number;
  silenceSkip: boolean;
  crossfadeEnabled: boolean;
  automixEnabled: boolean;
  crossfadeMs: number;
  normalizationEnabled: boolean;
  ttsAnnounceMode: GuildSettings["ttsAnnounceMode"];
}

function duckingPreview(volume: number, duckLevel: number) {
  if (duckLevel >= 1) return "TTS 재생 시 볼륨 유지";
  return `TTS 재생 시 음악 ${volume}% → ${Math.round(volume * duckLevel)}%`;
}

const toMusicForm = (settings: GuildSettings): MusicForm => ({
  repeat: settings.repeat,
  related: settings.related,
  enableController: settings.enableController,
  sponsorBlockSegments: settings.sponsorBlockSegments,
  volume: settings.volume,
  ttsVolume: settings.ttsVolume,
  ttsDuckLevel: settings.ttsDuckLevel,
  silenceSkip: settings.silenceSkip,
  crossfadeEnabled: settings.crossfadeEnabled,
  automixEnabled: settings.automixEnabled,
  crossfadeMs: settings.crossfadeMs,
  normalizationEnabled: settings.normalizationEnabled,
  ttsAnnounceMode: settings.ttsAnnounceMode,
});

type ToggleField = "enableController" | "related" | "silenceSkip" | "normalizationEnabled";

function useMusicToggle(
  field: ToggleField,
  label: string,
  draft: MusicForm | null,
  panel: {
    saving: boolean;
    baseline: MusicForm | null;
    commitExternal: (fields: Partial<MusicForm>) => void;
    restoreExternal: (formFields: Partial<MusicForm>, baselineFields: Partial<MusicForm>) => void;
  },
  save: (fields: Partial<GuildSettings>) => Promise<unknown>,
) {
  const value = draft?.[field] ?? false;
  return useFieldToggle<Partial<MusicForm>>({
    key: `music:${field}`,
    label,
    onCopy: `${label} 켜짐`,
    offCopy: `${label} 꺼짐`,
    checked: value,
    locked: panel.saving,
    current: { [field]: value },
    baseline: { [field]: panel.baseline?.[field] ?? value },
    fields: (next) => ({ [field]: next }),
    commit: panel.commitExternal,
    restore: panel.restoreExternal,
    save,
  });
}

function MusicSettingsPanel({ guildId }: { guildId: string }) {
  const panel = useSettingsPanel(guildId, toMusicForm, "음악 재생 설정 저장됨");
  const { patch, saving, form: draft } = panel;
  const { save } = useGuildSettings(guildId);

  const controller = useMusicToggle("enableController", "재생 컨트롤러 메시지", draft, panel, save);
  const related = useMusicToggle("related", "관련곡 자동 추천", draft, panel, save);
  const silenceSkip = useMusicToggle("silenceSkip", "무음 스킵", draft, panel, save);
  const normalization = useMusicToggle("normalizationEnabled", "볼륨 정규화", draft, panel, save);

  return (
    <SettingsPanel
      panel={panel}
      title="음악 재생"
      description="음악 재생 및 오디오 믹싱 기본값"
      notice={
        <InfoBox>
          <p>변경 사항은 다음 곡부터 적용돼요.</p>
        </InfoBox>
      }
    >
      {(form) => {
        const mode = transitionMode(form);
        const announceHint = ANNOUNCE_MODE_OPTIONS.find((option) => option.value === form.ttsAnnounceMode)?.hint ?? "";
        return (
          <div className="flex flex-col gap-6">
            <FeatureSection title="재생">
              <Field label="반복 모드">
                <SegmentedControl label="반복 모드" value={form.repeat} options={REPEAT_OPTIONS} onChange={(value) => patch({ repeat: value })} disabled={saving} />
              </Field>
              <SettingsToggleRow
                title="재생 컨트롤러 메시지"
                control={<InstantSwitch binding={controller} aria-label="재생 컨트롤러 메시지" />}
              />
              <SettingsToggleRow
                title="관련곡 자동 추천"
                description="대기열 종료 시 유사 곡 자동 재생"
                control={<InstantSwitch binding={related} aria-label="관련곡 자동 추천" />}
              />
            </FeatureSection>

            <FeatureSection title="곡 전환">
              <Field
                label="방식"
                description={
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {TRANSITION_HINTS[mode]}
                    <MixerInfoTip kind="crossfade" />
                  </span>
                }
              >
                <SegmentedControl label="곡 전환 방식" value={mode} options={TRANSITION_OPTIONS} onChange={(value) => patch(transitionFlags(value))} disabled={saving} />
              </Field>
              {mode !== "off" && (
                <Slider
                  label="크로스페이드 길이"
                  value={form.crossfadeMs}
                  onChange={(value) => patch({ crossfadeMs: value })}
                  min={CROSSFADE_MS_RANGE.min}
                  max={CROSSFADE_MS_RANGE.max}
                  step={100}
                  resetValue={GUILD_SETTINGS_DEFAULTS.crossfadeMs}
                  formatValue={(v) => `${(v / 1000).toFixed(1)}초`}
                  disabled={saving}
                />
              )}
            </FeatureSection>

            <FeatureSection title="볼륨">
              <Slider
                label="음악 볼륨"
                value={form.volume}
                onChange={(value) => patch({ volume: value })}
                min={0}
                max={MUSIC_VOLUME_RANGE.max}
                reference={100}
                resetValue={GUILD_SETTINGS_DEFAULTS.volume}
                formatValue={(v) => `${v}%`}
                disabled={saving}
              />
              <Slider
                label="TTS 볼륨"
                description="채팅 낭독·안내 음성 볼륨"
                value={form.ttsVolume}
                onChange={(value) => patch({ ttsVolume: value })}
                min={0}
                max={TTS_VOLUME_RANGE.max}
                reference={100}
                resetValue={GUILD_SETTINGS_DEFAULTS.ttsVolume}
                formatValue={(v) => `${v}%`}
                disabled={saving}
              />
              <Slider
                label="덕킹 볼륨"
                description={duckingPreview(form.volume, form.ttsDuckLevel)}
                value={Math.round(form.ttsDuckLevel * 100)}
                onChange={(value) => patch({ ttsDuckLevel: value / 100 })}
                min={0}
                max={Math.round(TTS_DUCK_LEVEL_RANGE.max * 100)}
                step={5}
                resetValue={Math.round(GUILD_SETTINGS_DEFAULTS.ttsDuckLevel * 100)}
                formatValue={(v) => `${v}%`}
                disabled={saving}
              />
            </FeatureSection>

            <FeatureAdvanced summary={`TTS ${ANNOUNCE_MODE_OPTIONS.find((option) => option.value === form.ttsAnnounceMode)?.label ?? ""}`}>
              <FeatureSection title="재생 품질">
                <SettingsToggleRow
                  title="무음 스킵"
                  description="곡 끝 무음 구간 자동 생략"
                  extra={<MixerInfoTip kind="silenceSkip" />}
                  control={<InstantSwitch binding={silenceSkip} aria-label="무음 스킵" />}
                />
                <SettingsToggleRow
                  title="볼륨 정규화"
                  description="트랙 간 음량 자동 균일화"
                  control={<InstantSwitch binding={normalization} aria-label="볼륨 정규화" />}
                />
              </FeatureSection>

              <FeatureSection title="TTS 믹싱">
                <Field label="음성 안내 방식" description={announceHint}>
                  <SegmentedControl
                    label="음성 안내 방식"
                    value={form.ttsAnnounceMode}
                    options={ANNOUNCE_MODE_OPTIONS}
                    onChange={(value) => patch({ ttsAnnounceMode: value })}
                    disabled={saving}
                  />
                </Field>
              </FeatureSection>

              <FeatureSection title="SponsorBlock">
                <Field
                  htmlFor="music-sponsorblock-segments"
                  label="건너뛸 구간"
                  description="선택한 YouTube 구간 자동 생략"
                >
                  <SearchableSelect
                    id="music-sponsorblock-segments"
                    multiple
                    options={SEGMENT_OPTIONS}
                    value={form.sponsorBlockSegments}
                    onChange={(value: string[]) => patch({ sponsorBlockSegments: value as MusicForm["sponsorBlockSegments"] })}
                    placeholder="건너뛸 구간 선택"
                    disabled={saving}
                  />
                </Field>
              </FeatureSection>
            </FeatureAdvanced>
          </div>
        );
      }}
    </SettingsPanel>
  );
}

export function MusicSettings({ guildId }: { guildId: string }) {
  return <MusicSettingsPanel guildId={guildId} />;
}
