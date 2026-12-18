"use client";

import { DEFAULT_GREETINGS, type GreetingKind } from "@sirubot/utils/memberGreeting";

import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useGreetingKind } from "@/hooks/use-member-greeting";
import { notifyApiError, notifySaved } from "@/lib/notify";

import { GREETING_CHANNEL_REASON, GREETING_META, GreetingSection, isGreetingChannelMissing, useGreetingToggle } from "./member-greeting/greeting-section";
import { FeaturePage } from "./feature-page";
import { ChannelListError } from "./settings-shared";

const KIND_COPY: Record<
  GreetingKind,
  { description: string; savedTitle: string; saveError: string }
> = {
  welcome: {
    description: "멤버 입장 시 환영 메시지·카드 발송",
    savedTitle: "환영 메시지 저장됨",
    saveError: "환영 메시지 저장 실패",
  },
  goodbye: {
    description: "멤버 퇴장 시 작별 메시지·카드 발송",
    savedTitle: "작별 메시지 저장됨",
    saveError: "작별 메시지 저장 실패",
  },
};

export function MemberGreetingSettings({
  guildId,
  visible,
  guildName,
  kind,
}: {
  guildId: string;
  visible: boolean;
  guildName: string | null;
  kind: GreetingKind;
}) {
  const {
    saved,
    draft,
    dirty,
    ready,
    error,
    isLoading,
    saving,
    save,
    patch,
    previewField,
    commitEnabled,
    testPending,
    testResult,
    startTest,
    reload,
  } = useGreetingKind(guildId, kind);
  const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId);

  const meta = GREETING_META[kind];
  const copy = KIND_COPY[kind];
  const currentDraft = draft ?? saved;
  const writer = { commit: commitEnabled, preview: previewField };
  const enabledToggle = useGreetingToggle({
    kind,
    field: "enabled",
    draft: currentDraft,
    saved,
    locked: saving,
    writer,
    onPatch: patch,
  });

  const waitingForChannel = draft !== null && isGreetingChannelMissing(draft, saved);

  const handleSave = async (): Promise<boolean> => {
    if (waitingForChannel) return false;
    return save().then(
      () => {
        notifySaved(copy.savedTitle);
        return true;
      },
      (err: unknown) => {
        notifyApiError(err, copy.saveError);
        return false;
      },
    );
  };

  return (
    <FeaturePage
      header={{
        title: meta.label,
        description: copy.description,
        toggle: enabledToggle,
      }}
      enabled={draft?.enabled}
      loading={isLoading || (!ready && !error)}
      error={error}
      onRetry={reload}
      saveBar={{ dirty, saving, onSave: handleSave, blockedReason: waitingForChannel ? GREETING_CHANNEL_REASON : undefined }}
    >
      {channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}
      {draft && (
        <GreetingSection
          guild={{
            id: guildId,
            name: guildName,
            visible,
            channels,
          }}
          config={{
            kind,
            draft,
            saved,
            saving,
            writer,
            onPatch: patch,
            onReset: () => patch({ ...DEFAULT_GREETINGS[kind], enabled: draft.enabled, channelId: draft.channelId }),
          }}
          layout={{ withIntro: false }}
          test={{
            pending: testPending,
            result: testResult,
            onTest: startTest,
          }}
        />
      )}
    </FeaturePage>
  );
}
