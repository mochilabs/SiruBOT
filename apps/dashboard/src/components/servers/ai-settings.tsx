"use client";

import { useState } from "react";
import { isChannelToggleActiveAnywhere } from "@sirubot/utils/guildSettingsContract";
import { Trash2 } from "lucide-react";

import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { useResourceForm } from "@/hooks/use-resource-form";
import { toApiError, toError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, fetchWithSessionRetry, useGuildResource } from "@/lib/swr";
import type { AiPolicy, ChannelToggle } from "@/types/settings";

import { ChannelToggleSection, useChannelToggleControl } from "./channel-toggle-section";
import { FeatureAdvanced } from "./feature-layout";
import { SettingsPanel } from "./settings-panel";

type AiForm = ChannelToggle;

export const aiFetcher = createApiFetcher<AiPolicy>("AI 설정 불러오기 실패", { sessionRetry: true });

const toAiForm = (policy: AiPolicy): AiForm => ({
  enabled: policy.enabled,
  enabledChannelIds: policy.enabledChannelIds,
  disabledChannelIds: policy.disabledChannelIds,
});

const AI_OFF: AiForm = { enabled: false, enabledChannelIds: [], disabledChannelIds: [] };

export async function putAiPolicy(url: string, body: Partial<AiForm>, onUnauthorized: () => void): Promise<AiPolicy> {
  const res = await fetchWithSessionRetry(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const error = await toApiError(res, "저장 실패");
    if (error.status === 401) onUnauthorized();
    throw error;
  }
  return (await res.json()) as AiPolicy;
}

async function deleteAiHistory(url: string): Promise<void> {
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) throw await toApiError(res, "기록 삭제 실패");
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
  const { form, baseline, dirty, saving, commitExternal, restoreExternal, submit } = resource;

  const current = form ?? AI_OFF;
  const control = useChannelToggleControl({
    guildId,
    key: "ai",
    label: "AI 채팅",
    current,
    baseline: baseline ?? current,
    locked: saving,
    commit: commitExternal,
    restore: restoreExternal,
    save: async (toggle) => {
      const policy = await putAiPolicy(guildUrl, toggle, redirectToLogin);
      void mutate({ ...policy }, { revalidate: false });
      return policy;
    },
  });

  const handleSave = async (): Promise<boolean> => {
    try {
      const next = await submit();
      if (next) await mutate(next, { revalidate: false });
      notifySaved("AI 설정 저장됨");
      return true;
    } catch (err) {
      notifyApiError(err, "저장 실패");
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
          toast.success("AI 대화 기록 삭제됨");
        },
        (err: unknown) => notifyApiError(err, "기록 삭제 실패"),
      )
      .finally(() => setDeleting(false));
  };

  const panel = {
    form,
    isLoading,
    error: error ? toError(error, "AI 설정 불러오기 실패") : null,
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
      description="AI 응답 채널 및 대화 기록 관리"
      toggle={control.binding}
      toggleLabel="AI 채팅 서버 기본값"
      toggleState={control.stateText}
      enabled={isChannelToggleActiveAnywhere(current)}
      offNotice={null}
    >
      {() => (
        <div className="flex flex-col gap-6">
          <ChannelToggleSection {...control.section} note="활성 채널에서 봇 멘션 시 응답" />

          <FeatureAdvanced summary={`대화 기록 ${historyCount}개 채널`}>
            <Field label="대화 기록 삭제">
              <Button
                variant="danger"
                loading={deleting}
                disabled={historyCount === 0}
                icon={deleting ? undefined : <Trash2 size={16} />}
                onClick={handleDeleteHistory}
                className={confirmDelete ? "ring-2 ring-destructive/50" : ""}
              >
                {confirmDelete ? "다시 클릭해 삭제" : "대화 기록 전체 삭제"}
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
