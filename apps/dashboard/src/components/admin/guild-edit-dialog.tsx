"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { WarningBox } from "@/components/servers/settings-shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SkeletonCard } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { type AdminGuildDetail } from "@/lib/guild-settings-options";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, useAuthedSWR } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

import { GuildCountsSummary, GuildEditForm } from "./guild-edit-fields";

const guildDetailFetcher = createApiFetcher<{ guild: AdminGuildDetail }>("서버 상세 정보를 불러오지 못했어요.");

function buildAdminGuildPayload(current: AdminGuildDetail) {
  return {
    volume: current.volume,
    ttsVolume: current.ttsVolume,
    repeat: current.repeat,
    related: current.related,
    enableController: current.enableController,
    aiEnabled: current.aiEnabled,
    ttsEnabled: current.ttsEnabled,
    customCommandPrefix: current.customCommandPrefix,
    jtcEnabled: current.jtcEnabled,
    jtcTemplate: current.jtcTemplate,
    jtcUserLimit: current.jtcUserLimit,
    silenceSkip: current.silenceSkip,
    crossfadeEnabled: current.crossfadeEnabled,
    automixEnabled: current.automixEnabled,
    crossfadeMs: current.crossfadeMs,
    normalizationEnabled: current.normalizationEnabled,
    ttsAnnounceMode: current.ttsAnnounceMode,
    emojiEnlargeEnabled: current.emojiEnlargeEnabled,
    quoteEnabled: current.quoteEnabled,
    embedFixEnabled: current.embedFixEnabled,
    embedFixSuppressOriginal: current.embedFixSuppressOriginal,
    embedFixTranslateLang: current.embedFixTranslateLang,
    countingEnabled: current.countingEnabled,
    djRoleId: current.djRoleId?.trim() || null,
    textChannelId: current.textChannelId?.trim() || null,
    voiceChannelId: current.voiceChannelId?.trim() || null,
    textChannelInputPlay: current.textChannelInputPlay,
    countingChannelId: current.countingChannelId?.trim() || null,
  };
}

export function GuildEditDialog({
  guildId,
  open,
  onOpenChange,
  onSaved,
}: {
  guildId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { data, error, isLoading, mutate } = useAuthedSWR<{ guild: AdminGuildDetail }>(
    open ? `/api/admin/guilds/${guildId}` : null,
    "/admin",
    { fetcher: guildDetailFetcher },
  );

  const guild = data?.guild;
  const [draft, setDraft] = useState<Partial<AdminGuildDetail>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"clearChat" | "deleteGuild" | null>(null);

  const current = guild ? { ...guild, ...draft } : null;

  async function handleSave() {
    if (!current) return;
    await withPending(setSaving, async () => {
      try {
        const res = await fetch(`/api/admin/guilds/${guildId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildAdminGuildPayload(current)),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(body?.error ?? "서버 데이터 저장에 실패했어요.");
          return;
        }
        setDraft({});
        await mutate(body, { revalidate: false });
        onSaved();
        notifySaved("서버 데이터를 저장했어요.");
      } catch (err) {
        notifyApiError(err, "서버 데이터 저장에 실패했어요.");
      }
    });
  }

  async function handleClearChatHistory() {
    await withPending(setClearingChat, async () => {
      try {
        const res = await fetch(`/api/admin/guilds/${guildId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clearChatHistory: true }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(body?.error ?? "대화 기록 삭제에 실패했어요.");
          return;
        }
        await mutate(body, { revalidate: false });
        onSaved();
        toast.success("이 서버의 AI 채널 대화 기록을 모두 비웠어요.");
      } catch (err) {
        notifyApiError(err, "대화 기록 삭제에 실패했어요.");
      }
    });
  }

  async function handleDeleteGuild() {
    await withPending(setDeleting, async () => {
      try {
        const res = await fetch(`/api/admin/guilds/${guildId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          toast.error(body?.error ?? "서버 데이터 삭제에 실패했어요.");
          return;
        }
        onSaved();
        onOpenChange(false);
        toast.success(`서버(${guildId}) 데이터를 초기화했어요.`);
      } catch (err) {
        notifyApiError(err, "서버 데이터 삭제에 실패했어요.");
      }
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[88svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>서버 데이터 편집 <span className="font-mono text-muted-foreground">{guildId}</span></DialogTitle>
            <DialogDescription>
              변경 사항은 저장 즉시 DB에 반영되고 Redis를 통해 봇 캐시가 무효화돼요.
            </DialogDescription>
          </DialogHeader>

          {isLoading && !current ? (
            <div className="space-y-3 py-4">
              <SkeletonCard className="h-24" />
              <SkeletonCard className="h-36" />
            </div>
          ) : error && !current ? (
            <WarningBox>
              서버 상세 정보를 불러오지 못했어요. ({error.message})
            </WarningBox>
          ) : current ? (
            <div className="space-y-5 py-2">
              <GuildCountsSummary counts={current.counts} />
              <GuildEditForm current={current} saving={saving} setDraft={setDraft} />

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-2 p-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-bold text-foreground">데이터 초기화</p>
                  <p className="text-muted-foreground">
                    AI 대화 기록을 비우거나 이 서버의 DB 행 전체를 삭제할 수 있어요.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={clearingChat}
                    disabled={saving || deleting}
                    onClick={() => setConfirmAction("clearChat")}
                  >
                    AI 대화 기록 비우기 ({current.counts.chatHistoryChannels})
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={deleting}
                    disabled={saving || clearingChat}
                    icon={<Trash2 size={14} />}
                    onClick={() => setConfirmAction("deleteGuild")}
                  >
                    서버 데이터 삭제
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <DialogClose render={<Button variant="ghost" />}>닫기</DialogClose>
            <Button
              variant="primary"
              loading={saving}
              disabled={!current}
              onClick={() => void handleSave()}
            >
              저장하기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === "clearChat" ? "AI 대화 기록 비우기" : "서버 데이터 삭제"}
        confirmLabel={confirmAction === "clearChat" ? "비우기" : "삭제하기"}
        loading={clearingChat || deleting}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          const action = confirmAction;
          if (action === "clearChat") {
            void handleClearChatHistory().finally(() => setConfirmAction(null));
          } else if (action === "deleteGuild") {
            void handleDeleteGuild().finally(() => setConfirmAction(null));
          }
        }}
      >
        {confirmAction === "clearChat" ? (
          <>
            서버 <strong className="font-mono">{guildId}</strong>의 AI 채널 대화 기록을 모두 비울까요?
          </>
        ) : confirmAction === "deleteGuild" ? (
          <>
            서버 <strong className="font-mono">{guildId}</strong>의 DB 설정 및 관련 데이터를 모두 삭제할까요? 이 작업은 되돌릴 수 없어요.
          </>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
