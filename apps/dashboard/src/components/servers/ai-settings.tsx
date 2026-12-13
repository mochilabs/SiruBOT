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
import { InfoBox } from "./settings-shared";

type AiForm = ChannelToggle;

export const aiFetcher = createApiFetcher<AiPolicy>("AI 설정을 불러오지 못했어요.", { sessionRetry: true });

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
      toggle={control.binding}
      toggleLabel="AI 채팅 서버 기본값"
      toggleState={control.stateText}
      enabled={isChannelToggleActiveAnywhere(current)}
      offNotice="어느 채널에서도 답하지 않아요. 기본값을 켜거나 채널별 기능에서 켤 채널을 골라 주세요."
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
          <ChannelToggleSection {...control.section} note="켜진 채널에서 봇을 멘션하면 답해요. (@everyone 제외)" />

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
