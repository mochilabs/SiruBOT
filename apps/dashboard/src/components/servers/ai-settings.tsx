"use client";

import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useResourceForm } from "@/hooks/use-resource-form";
import { toApiError, toError } from "@/lib/api-error";
import { type ChannelScope, channelScopeView, toggleForChannels, toggleForScope, toggleForSwitch } from "@/lib/channel-toggle-scope";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, fetchWithSessionRetry, useGuildResource } from "@/lib/swr";
import type { AiPolicy, ChannelToggle } from "@/types/settings";

import { FeatureAdvanced, FeatureSection } from "./feature-layout";
import { useInstantToggle } from "./instant-switch";
import { SettingsPanel } from "./settings-panel";
import { ChannelListError, InfoBox, WarningBox } from "./settings-shared";

type AiForm = ChannelToggle;

const SCOPE_OPTIONS: readonly SegmentedOption<"all" | "channels">[] = [
  { value: "all", label: "모든 채널" },
  { value: "channels", label: "특정 채널" },
];

const SCOPE_HINTS = {
  all: "멘션하면 어떤 텍스트 채널에서든 답해요. (@everyone 제외)",
  channels: "아래에서 선택한 채널에서만 답해요.",
} as const;

const aiFetcher = createApiFetcher<AiPolicy>("AI 설정을 불러오지 못했어요.", { sessionRetry: true });

const toAiForm = (policy: AiPolicy): AiForm => ({
  enabled: policy.enabled,
  enabledChannelIds: policy.enabledChannelIds,
  disabledChannelIds: policy.disabledChannelIds,
});

const AI_OFF: AiForm = { enabled: false, enabledChannelIds: [], disabledChannelIds: [] };

async function putAiPolicy(url: string, body: Partial<AiForm>, onUnauthorized: () => void): Promise<AiPolicy> {
  const res = await fetchWithSessionRetry(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const error = await toApiError(res, "저장에 실패했어요.");
    if (error.status === 401) onUnauthorized();
    throw error;
  }
  return (await res.json()) as AiPolicy;
}

async function deleteAiHistory(url: string): Promise<void> {
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) throw await toApiError(res, "기록 삭제에 실패했어요.");
}

function AiSettingsPanel({ guildId }: { guildId: string }) {
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const { armedId: confirmTarget, request: requestDelete } = useConfirmDelete();
  const confirmDelete = confirmTarget === "history";

  const { data, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<AiPolicy>(guildId, "/ai", { fetcher: aiFetcher });
  const resource = useResourceForm<AiForm, AiPolicy>({
    data,
    map: toAiForm,
    save: (form) => putAiPolicy(guildUrl, form, redirectToLogin),
  });
  const { form, baseline, dirty, saving, patch, commitExternal, restoreExternal, submit } = resource;

  const [preferredScope, setPreferredScope] = useState<ChannelScope | null>(null);
  // Channels picked earlier, so switching off and back on (or all → channels) can bring them back.
  const [rememberedIds, setRememberedIds] = useState<string[]>([]);
  const current = form ?? AI_OFF;
  const view = channelScopeView(current, preferredScope, rememberedIds);
  const restoreIds = current.enabledChannelIds.length > 0 ? current.enabledChannelIds : rememberedIds;
  const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, view.scope === "channels");

  const rollbackRef = useRef<{ form: AiForm; baseline: AiForm }>({ form: AI_OFF, baseline: AI_OFF });
  const undoTargetRef = useRef<AiForm | null>(null);
  const targetRef = useRef<AiForm>(AI_OFF);
  const pendingUndoRef = useRef(false);

  const toggle = useInstantToggle<AiPolicy>({
    key: "ai:enabled",
    label: "AI 채팅",
    checked: view.active,
    locked: saving,
    onCopy: "AI 채팅을 켰어요.",
    offCopy: "AI 채팅을 껐어요.",
    onOptimistic: (next, undo) => {
      rollbackRef.current = { form: current, baseline: baseline ?? (data ? toAiForm(data) : AI_OFF) };
      pendingUndoRef.current = undo;
      if (!next && current.enabledChannelIds.length > 0) setRememberedIds(current.enabledChannelIds);
      const target = undo && undoTargetRef.current !== null ? undoTargetRef.current : toggleForSwitch(current, next, view.scope, restoreIds);
      targetRef.current = target;
      commitExternal(target);
    },
    write: () => putAiPolicy(guildUrl, targetRef.current, redirectToLogin),
    onCommitted: (_next, policy) => {
      if (!pendingUndoRef.current) undoTargetRef.current = rollbackRef.current.form;
      void mutate({ ...policy }, { revalidate: false });
    },
    onRollback: () => restoreExternal(rollbackRef.current.form, rollbackRef.current.baseline),
  });

  const handleSave = async (): Promise<boolean> => {
    try {
      const next = await submit();
      if (next) await mutate(next, { revalidate: false });
      notifySaved("AI 설정을 저장했어요.");
      return true;
    } catch (err) {
      notifyApiError(err, "저장에 실패했어요.");
      return false;
    }
  };

  const handleDeleteHistory = () => {
    if (!requestDelete("history")) return;
    setDeleting(true);
    void deleteAiHistory(`${guildUrl}/history`)
      .then(
        () => {
          void mutate((prev) => (prev ? { ...prev, historyCount: 0 } : prev), { revalidate: false });
          toast.success("이 서버의 AI 대화 기록을 삭제했어요.");
        },
        (err: unknown) => notifyApiError(err, "기록 삭제에 실패했어요."),
      )
      .finally(() => setDeleting(false));
  };

  const panel = {
    form,
    isLoading,
    error: error ? toError(error, "AI 설정을 불러오지 못했어요.") : null,
    dirty,
    saving,
    handleSave,
    reload: () => void mutate(),
  };
  const historyCount = data?.historyCount ?? 0;

  return (
    <SettingsPanel
      panel={panel}
      title="AI 채팅"
      description="응답할 채널 범위와 지침을 관리해요."
      toggle={toggle}
      enabled={view.active}
      notice={
        <InfoBox>
          <p>
            디스코드에서 <span className="font-semibold text-foreground">/설정</span> 명령어의 AI 채팅 페이지에서도 사용 범위를 바꿀 수 있어요.
          </p>
        </InfoBox>
      }
    >
      {() => (
        <div className="flex flex-col gap-6">
          <FeatureSection title="응답">
            <Field label="동작 범위" description={SCOPE_HINTS[view.scope]}>
              <SegmentedControl
                label="AI 채팅 응답 범위"
                value={view.scope}
                options={SCOPE_OPTIONS}
                disabled={saving}
                onChange={(value) => {
                  setPreferredScope(value);
                  if (!view.active) return;
                  if (current.enabledChannelIds.length > 0) setRememberedIds(current.enabledChannelIds);
                  patch(toggleForScope(current, value, restoreIds));
                }}
              />
            </Field>
            {view.scope === "all" && view.excludedCount > 0 && (
              <p className="text-sm text-muted-foreground">디스코드에서 따로 끈 채널 {view.excludedCount}개에서는 답하지 않아요.</p>
            )}

            {view.scope === "channels" && (
              <div className="space-y-3">
                <Field label="허용 채널" description="선택한 텍스트 채널에서만 AI가 답해요. 여러 개를 고를 수 있어요.">
                  <ChannelSelect
                    multiple
                    channels={channels}
                    types={CHANNEL_TYPE_GROUP.chat}
                    searchPlaceholder="채널 검색..."
                    placeholder="채널을 선택해 주세요"
                    value={view.channelIds}
                    onChange={(ids) => {
                      // While AI chat is off, picks are only remembered: switching on applies them.
                      setPreferredScope("channels");
                      setRememberedIds(ids);
                      if (view.active) patch(toggleForChannels(ids));
                    }}
                    disabled={saving}
                  />
                </Field>
                {channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}
                {!channelsError && view.pendingChannels && <p className="text-sm text-muted-foreground">채널을 고르기 전까지는 지금처럼 모든 채널에서 동작해요.</p>}
                {!channelsError && !view.pendingChannels && view.channelIds.length === 0 && (
                  <WarningBox>허용 채널이 0개면 어디서도 응답하지 않아요. 채널을 최소 1개 선택해 주세요.</WarningBox>
                )}
              </div>
            )}
          </FeatureSection>

          <FeatureAdvanced summary={`대화 기록 ${historyCount}개 채널`}>
            <Field label="대화 기록 삭제" description="AI가 기억하는 이 서버의 대화 기록을 전부 지워요.">
              <Button
                variant="danger"
                loading={deleting}
                disabled={historyCount === 0}
                icon={deleting ? undefined : <Trash2 size={16} />}
                onClick={handleDeleteHistory}
                className={confirmDelete ? "ring-2 ring-destructive/50" : ""}
              >
                {confirmDelete ? "정말 삭제할까요?" : "대화 기록 전체 삭제"}
              </Button>
            </Field>
          </FeatureAdvanced>
        </div>
      )}
    </SettingsPanel>
  );
}

export function AiSettings({ guildId }: { guildId: string }) {
  return <AiSettingsPanel guildId={guildId} />;
}
