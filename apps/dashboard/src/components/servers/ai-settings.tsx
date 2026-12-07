"use client";

import { useRef, useState } from "react";
import { Bot, Trash2 } from "lucide-react";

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
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, fetchWithSessionRetry, useGuildResource } from "@/lib/swr";
import type { AiMode, AiPolicy } from "@/types/settings";

import { FeatureAdvanced, FeatureSection } from "./feature-layout";
import { useInstantToggle } from "./instant-switch";
import { SettingsPanel } from "./settings-panel";
import { ChannelListError, InfoBox, WarningBox } from "./settings-shared";

interface AiForm {
  mode: AiMode;
  channelIds: string[];
}

const SCOPE_OPTIONS: readonly SegmentedOption<"all" | "channels">[] = [
  { value: "all", label: "모든 채널" },
  { value: "channels", label: "특정 채널" },
];

const SCOPE_HINTS = {
  all: "멘션하면 어떤 텍스트 채널에서든 답해요. (@everyone 제외)",
  channels: "아래에서 선택한 채널에서만 답해요.",
} as const;

const aiFetcher = createApiFetcher<AiPolicy>("AI 설정을 불러오지 못했어요.", { sessionRetry: true });

const toAiForm = (policy: AiPolicy): AiForm => ({ mode: policy.mode, channelIds: policy.channelIds });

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

  const [preferredScope, setPreferredScope] = useState<"all" | "channels" | null>(null);
  const mode = form?.mode ?? "off";
  const baselineMode = baseline?.mode ?? data?.mode ?? "off";
  const effectiveScope: "all" | "channels" = mode === "off" ? (preferredScope ?? ((form?.channelIds.length ?? 0) > 0 ? "channels" : "all")) : mode;
  const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, effectiveScope === "channels");

  const restoredMode: AiMode = effectiveScope;
  const rollbackRef = useRef<{ form: AiMode; baseline: AiMode }>({ form: "off", baseline: "off" });
  const undoModeRef = useRef<AiMode | null>(null);
  const targetModeRef = useRef<AiMode>("off");
  const pendingUndoRef = useRef(false);

  const toggle = useInstantToggle<AiPolicy>({
    key: "ai:mode",
    label: "AI 채팅",
    checked: mode !== "off",
    locked: saving,
    onCopy: "AI 채팅을 켰어요.",
    offCopy: "AI 채팅을 껐어요.",
    onOptimistic: (next, undo) => {
      rollbackRef.current = { form: mode, baseline: baselineMode };
      pendingUndoRef.current = undo;
      const target: AiMode = undo && undoModeRef.current !== null ? undoModeRef.current : (next ? restoredMode : "off");
      targetModeRef.current = target;
      commitExternal({ mode: target });
    },
    write: () => putAiPolicy(guildUrl, { mode: targetModeRef.current }, redirectToLogin),
    onCommitted: (_next, policy) => {
      if (!pendingUndoRef.current) undoModeRef.current = rollbackRef.current.form;
      void mutate({ ...policy }, { revalidate: false });
    },
    onRollback: () => restoreExternal({ mode: rollbackRef.current.form }, { mode: rollbackRef.current.baseline }),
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
      icon={<Bot className="h-5 w-5" />}
      title="AI 채팅 설정"
      description="응답할 채널 범위와 지침을 관리해요."
      toggle={toggle}
      enabled={mode !== "off"}
      notice={
        <InfoBox>
          <p>
            디스코드에서 <span className="font-semibold text-foreground">/설정</span> 명령어의 AI 채팅 페이지에서도 사용 범위를 바꿀 수 있어요.
          </p>
        </InfoBox>
      }
    >
      {(current) => (
        <div className="flex flex-col gap-6">
          <FeatureSection title="응답">
            <Field label="동작 범위" description={SCOPE_HINTS[effectiveScope]}>
              <SegmentedControl
                label="AI 채팅 응답 범위"
                value={effectiveScope}
                options={SCOPE_OPTIONS}
                disabled={saving}
                onChange={(value) => {
                  setPreferredScope(value);
                  if (current.mode !== "off") patch({ mode: value });
                }}
              />
            </Field>

            {effectiveScope === "channels" && (
              <div className="space-y-3">
                <Field label="허용 채널" description="선택한 텍스트 채널에서만 AI가 답해요. 여러 개를 고를 수 있어요.">
                  <ChannelSelect
                    multiple
                    channels={channels}
                    types={CHANNEL_TYPE_GROUP.chat}
                    searchPlaceholder="채널 검색..."
                    placeholder="채널을 선택해 주세요"
                    value={current.channelIds}
                    onChange={(ids) => patch({ channelIds: ids })}
                    disabled={saving}
                  />
                </Field>
                {channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}
                {!channelsError && current.channelIds.length === 0 && (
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
