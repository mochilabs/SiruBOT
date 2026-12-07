"use client";

import { DEFAULT_GREETINGS, type GreetingKind } from "@sirubot/utils/memberGreeting";
import { UserMinus, UserPlus } from "lucide-react";

import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useGreetingKind } from "@/hooks/use-member-greeting";
import { notifyApiError, notifySaved } from "@/lib/notify";

import { GREETING_CHANNEL_REASON, GREETING_META, GreetingSection, isGreetingChannelMissing, useGreetingToggle } from "./member-greeting/greeting-section";
import { FeaturePage } from "./feature-page";
import { ChannelListError } from "./settings-shared";

const KIND_COPY: Record<
  GreetingKind,
  { description: string; savedTitle: string; savedHint: string; saveError: string }
> = {
  welcome: {
    description: "멤버가 들어오면 환영 메시지와 카드를 보내요.",
    savedTitle: "환영 메시지 설정을 저장했어요.",
    savedHint: "멤버 입장 때 새 설정이 적용돼요.",
    saveError: "환영 메시지 설정을 저장하지 못했어요.",
  },
  goodbye: {
    description: "멤버가 나가면 작별 메시지와 카드를 보내요.",
    savedTitle: "작별 메시지 설정을 저장했어요.",
    savedHint: "멤버 퇴장 때 새 설정이 적용돼요.",
    saveError: "작별 메시지 설정을 저장하지 못했어요.",
  },
};

export function MemberGreetingSettings({
  guildId,
  visible,
  guildName,
  kind = "welcome",
  onBack,
}: {
  guildId: string;
  visible: boolean;
  guildName: string | null;
  kind?: GreetingKind;
  onBack?: () => void;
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
        notifySaved(copy.savedTitle, copy.savedHint);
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
        icon: kind === "welcome" ? <UserPlus className="h-5 w-5" /> : <UserMinus className="h-5 w-5" />,
        title: meta.label,
        description: copy.description,
        toggle: enabledToggle,
        backToList: onBack,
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
          kind={kind}
          guildId={guildId}
          visible={visible}
          guildName={guildName}
          draft={draft}
          saved={saved}
          channels={channels}
          saving={saving}
          writer={writer}
          testPending={testPending}
          testResult={testResult}
          onPatch={patch}
          onReset={() => patch({ ...DEFAULT_GREETINGS[kind], enabled: draft.enabled, channelId: draft.channelId })}
          onTest={startTest}
        />
      )}
    </FeaturePage>
  );
}
