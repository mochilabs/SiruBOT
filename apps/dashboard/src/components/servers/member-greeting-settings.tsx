"use client";

import { DEFAULT_GREETINGS, type GreetingConfig, type GreetingKind } from "@sirubot/utils/memberGreeting";
import { UserPlus } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import { sameGreetingConfig, useMemberGreeting } from "@/hooks/use-member-greeting";
import { notifyApiError, notifySaved } from "@/lib/notify";

import { GREETING_CHANNEL_REASON, GreetingSection, isGreetingEnablePending } from "./member-greeting/greeting-section";
import { FeaturePage } from "./feature-page";
import { ChannelListError } from "./settings-shared";

const KINDS: readonly GreetingKind[] = ["welcome", "goodbye"];

export function MemberGreetingSettings({ guildId, visible, guildName }: { guildId: string; visible: boolean; guildName: string | null }) {
  const {
    pair,
    drafts,
    error,
    isLoading,
    saving,
    save,
    patchKind,
    previewField,
    commitEnabled,
    testPending,
    testResults,
    startTest,
    reload,
  } = useMemberGreeting(guildId);
  const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId);

  const savedOr = (kind: GreetingKind): GreetingConfig => pair?.[kind] ?? DEFAULT_GREETINGS[kind];
  const dirtyOf = (kind: GreetingKind) => {
    const draft = drafts[kind];
    return draft !== null && !sameGreetingConfig(draft, savedOr(kind));
  };
  const anyDirty = KINDS.some(dirtyOf);
  const waitingForChannel = KINDS.some((kind) => {
    const draft = drafts[kind];
    return draft !== null && isGreetingEnablePending(draft, savedOr(kind)) && !draft.channelId;
  });

  const handleSave = async (): Promise<boolean> => {
    if (waitingForChannel) return false;
    return save().then(
      () => {
        notifySaved("인사 설정을 저장했어요.", "멤버 입장·퇴장 때 새 설정이 적용돼요.");
        return true;
      },
      (err: unknown) => {
        notifyApiError(err, "인사 설정을 저장하지 못했어요.");
        return false;
      },
    );
  };

  const ready = pair !== undefined && drafts.welcome !== null && drafts.goodbye !== null;

  return (
    <Tabs defaultValue="welcome" className="contents">
      <FeaturePage
        header={{
          icon: <UserPlus className="h-5 w-5" />,
          title: "멤버 인사",
          description: "멤버가 들어오거나 나갈 때 환영, 작별 메시지와 카드 이미지를 보내요.",
          action: (
            <TabsList variant="default" aria-label="멤버 인사 유형">
              <TabsTrigger value="welcome">환영</TabsTrigger>
              <TabsTrigger value="goodbye">작별</TabsTrigger>
            </TabsList>
          ),
        }}
        loading={isLoading || (!ready && !error)}
        error={error}
        onRetry={reload}
        saveBar={{ dirty: anyDirty, saving, onSave: handleSave, blockedReason: waitingForChannel ? GREETING_CHANNEL_REASON : undefined }}
      >
        {channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}
        {KINDS.map((kind) => {
          const draft = drafts[kind];
          if (!draft) return null;
          return (
            <TabsContent key={kind} value={kind} className="min-w-0 pt-0">
              <GreetingSection
                kind={kind}
                guildId={guildId}
                visible={visible}
                guildName={guildName}
                draft={draft}
                saved={savedOr(kind)}
                channels={channels}
                saving={saving}
                withEnabledRow
                writer={{ commit: (field, value) => commitEnabled(kind, field, value), preview: (fields) => previewField(kind, fields) }}
                testPending={testPending(kind)}
                testResult={testResults[kind]}
                onPatch={(next) => patchKind(kind, next)}
                onReset={() => patchKind(kind, { ...DEFAULT_GREETINGS[kind], enabled: draft.enabled, channelId: draft.channelId })}
                onTest={() => startTest(kind)}
              />
            </TabsContent>
          );
        })}
      </FeaturePage>
    </Tabs>
  );
}
