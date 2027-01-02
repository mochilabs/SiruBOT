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

import { FairQueueInfoTip } from "./fair-queue-info-tip";
import { AnnounceInfoTip } from "./feature-info-tips";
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
  off: "겹치기 없이 곡이 끝나면 다음 곡을 이어서 재생해요.",
  crossfade: "고정 길이로 두 곡을 겹쳐서 이어줘요.",
  automix: "곡 분석에 맞춰 자연스럽게 이어줘요.",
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
  panelLyrics: boolean;
  sponsorBlockSegments: GuildSettings["sponsorBlockSegments"];
  volume: number;
  ttsVolume: number;
  ttsDuckLevel: number;
  silenceSkip: boolean;
  crossfadeEnabled: boolean;
  automixEnabled: boolean;
  crossfadeMs: number;
  normalizationEnabled: boolean;
  fairQueueEnabled: boolean;
  ttsAnnounceMode: GuildSettings["ttsAnnounceMode"];
}

function duckingPreview(volume: number, duckLevel: number) {
  if (duckLevel >= 1) return "읽어주는 동안에도 음악을 낮추지 않아요.";
  return `읽어주는 동안 음악이 ${volume}% → ${Math.round(volume * duckLevel)}%로 낮아져요.`;
}

const toMusicForm = (settings: GuildSettings): MusicForm => ({
  repeat: settings.repeat,
  related: settings.related,
  enableController: settings.enableController,
  panelLyrics: settings.panelLyrics,
  sponsorBlockSegments: settings.sponsorBlockSegments,
  volume: settings.volume,
  ttsVolume: settings.ttsVolume,
  ttsDuckLevel: settings.ttsDuckLevel,
  silenceSkip: settings.silenceSkip,
  crossfadeEnabled: settings.crossfadeEnabled,
  automixEnabled: settings.automixEnabled,
  crossfadeMs: settings.crossfadeMs,
  normalizationEnabled: settings.normalizationEnabled,
  fairQueueEnabled: settings.fairQueueEnabled,
  ttsAnnounceMode: settings.ttsAnnounceMode,
});

type ToggleField = "enableController" | "panelLyrics" | "related" | "silenceSkip" | "normalizationEnabled" | "fairQueueEnabled";

function useMusicToggle(
  field: ToggleField,
  label: string,
  particle: "을" | "를",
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
    onCopy: `${label}${particle} 켰어요.`,
    offCopy: `${label}${particle} 껐어요.`,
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

interface MusicSettingsProps {
  guildId: string;
  /** False while the bot does not show pinned panel lyrics on any server. */
  panelLyricsEnabled: boolean;
}

function MusicSettingsPanel({ guildId, panelLyricsEnabled }: MusicSettingsProps) {
  const panel = useSettingsPanel(guildId, toMusicForm, "음악 재생 설정을 저장했어요.");
  const { patch, saving, form: draft } = panel;
  const { save, settings } = useGuildSettings(guildId);
  const showPanelLyrics = panelLyricsEnabled && Boolean(settings?.panelChannelId);

  const controller = useMusicToggle("enableController", "재생 컨트롤러 메시지", "를", draft, panel, save);
  const panelLyrics = useMusicToggle("panelLyrics", "고정 패널 실시간 가사", "를", draft, panel, save);
  const fairQueue = useMusicToggle("fairQueueEnabled", "페어큐", "를", draft, panel, save);
  const related = useMusicToggle("related", "추천곡 자동재생", "을", draft, panel, save);
  const silenceSkip = useMusicToggle("silenceSkip", "무음 스킵", "을", draft, panel, save);
  const normalization = useMusicToggle("normalizationEnabled", "볼륨 정규화", "를", draft, panel, save);

  return (
    <SettingsPanel
      panel={panel}
      title="음악 설정"
      notice={
        <InfoBox>
          <p>재생 중에 바꾼 설정은 지금 플레이어에 바로 적용돼요. 읽어주기 설정은 다음 음성 안내부터 반영돼요.</p>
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
                <SegmentedControl className="grid w-full sm:inline-grid sm:w-auto" label="반복 모드" value={form.repeat} options={REPEAT_OPTIONS} onChange={(value) => patch({ repeat: value })} disabled={saving} />
              </Field>
              <SettingsToggleRow
                title="재생 컨트롤러 메시지"
                description="재생 중에 컨트롤러 메시지를 띄워요. 고정 패널 채널에서는 이 설정과 관계없이 항상 보여요."
                control={<InstantSwitch binding={controller} aria-label="재생 컨트롤러 메시지" />}
              />
              {showPanelLyrics && (
                <SettingsToggleRow
                  title="고정 패널 실시간 가사"
                  description="고정 패널에 지금 부르는 가사를 보여줘요. 시간이 맞는 가사가 있는 곡에서만 나와요."
                  control={<InstantSwitch binding={panelLyrics} aria-label="고정 패널 실시간 가사" />}
                />
              )}
              <SettingsToggleRow
                title="페어큐 (FairQueue™)"
                extra={<FairQueueInfoTip />}
                description="곡을 넣으면 신청한 사람끼리 한 곡씩 번갈아 나오게 놓아요."
                control={<InstantSwitch binding={fairQueue} aria-label="페어큐" />}
              />
              <SettingsToggleRow
                title="추천곡 자동재생"
                description="대기열이 끝나면 비슷한 곡을 이어서 재생해요."
                control={<InstantSwitch binding={related} aria-label="추천곡 자동재생" />}
              />
            </FeatureSection>

            <FeatureSection title="곡 전환">
              <Field
                label="방식"
                description={
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {TRANSITION_HINTS[mode]}
                    <MixerInfoTip kind={mode === "automix" ? "automix" : "crossfade"} />
                  </span>
                }
              >
                <SegmentedControl className="grid w-full sm:inline-grid sm:w-auto" label="곡 전환 방식" value={mode} options={TRANSITION_OPTIONS} onChange={(value) => patch(transitionFlags(value))} disabled={saving} />
              </Field>
              {mode !== "off" && (
                <Slider
                  label="크로스페이드 길이"
                  description="0.5초 ~ 15초. 길수록 두 곡이 더 오래 겹쳐요."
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
                description="서버 음악 볼륨이에요. 재생 중이면 지금 볼륨에도 바로 적용돼요."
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
                label="읽어주는 목소리 볼륨"
                description="채팅 읽어주기와 안내 음성의 볼륨이에요."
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
                  description="다음 곡을 미리 받아 재생 사이의 끊김을 없애요."
                  extra={<MixerInfoTip kind="silenceSkip" />}
                  control={<InstantSwitch binding={silenceSkip} aria-label="무음 스킵" />}
                />
                <SettingsToggleRow
                  title="볼륨 정규화"
                  description="소리가 큰 곡을 줄여서 곡마다 비슷하게 맞춰요."
                  extra={<MixerInfoTip kind="normalization" />}
                  control={<InstantSwitch binding={normalization} aria-label="볼륨 정규화" />}
                />
              </FeatureSection>

              <FeatureSection title="음성 안내와 음악">
                <Field
                  label="음성 안내 방식"
                  description={
                    <span className="inline-flex flex-wrap items-center gap-1">
                      {announceHint}
                      <AnnounceInfoTip mode={form.ttsAnnounceMode} />
                    </span>
                  }
                >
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
                  description="YouTube 영상에서 선택한 구간을 자동으로 건너뛰어요. 재생 중인 곡에도 바로 반영돼요."
                >
                  <SearchableSelect
                    id="music-sponsorblock-segments"
                    multiple
                    options={SEGMENT_OPTIONS}
                    value={form.sponsorBlockSegments}
                    onChange={(value: string[]) => patch({ sponsorBlockSegments: value as MusicForm["sponsorBlockSegments"] })}
                    placeholder="구간을 선택하지 않으면 건너뛰지 않아요"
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

export function MusicSettings(props: MusicSettingsProps) {
  return <MusicSettingsPanel {...props} />;
}
