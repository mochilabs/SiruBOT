"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { Field } from "@/components/primitives/field";
import { WarningBox } from "@/components/servers/settings-shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SkeletonCard } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { useAuthedSWR } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

interface AdminUserDetail {
  id: string;
  birthMonth: number | null;
  birthDay: number | null;
  intro: string | null;
  aiMemoryOptOut: boolean;
  longTermMemory: string;
  shortTermTurns: Array<{
    q: string;
    a: string;
    at: number;
    channelId: string;
  }>;
  tidiedAt: string | null;
  counts: {
    playlists: number;
    gameRecords: number;
    history: number;
    ttsSettings: number;
  };
  createdAt: string | null;
  updatedAt: string | null;
}

export function UserEditDialog({
  userId,
  open,
  onOpenChange,
  onSaved,
}: {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { data, error, isLoading, mutate } = useAuthedSWR<{
    user: AdminUserDetail;
  }>(open ? `/api/admin/users/${userId}` : null, "/admin");

  const user = data?.user;
  const [birthMonth, setBirthMonth] = useState<string | null>(null);
  const [birthDay, setBirthDay] = useState<string | null>(null);
  const [intro, setIntro] = useState<string | null>(null);
  const [aiMemoryOptOut, setAiMemoryOptOut] = useState<boolean | null>(null);
  const [longTermMemory, setLongTermMemory] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [clearingAction, setClearingAction] = useState<
    "shortTerm" | "gameRecords" | null
  >(null);
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  async function handleClearAction(kind: "shortTerm" | "gameRecords") {
    setClearingAction(kind);
    try {
      const payload =
        kind === "shortTerm"
          ? { clearShortTermMemory: true }
          : { clearGameRecords: true };
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body?.error ?? "세부 데이터를 비우지 못했어요.");
        return;
      }
      await mutate(body, { revalidate: false });
      onSaved();
      notifySaved(
        kind === "shortTerm"
          ? "단기 대화 기억을 비웠어요."
          : "미니게임 전적을 초기화했어요.",
        null,
      );
    } catch (err) {
      notifyApiError(err, "세부 데이터를 비우지 못했어요.");
    } finally {
      setClearingAction(null);
    }
  }

  const currentMonth =
    birthMonth !== null
      ? birthMonth
      : user?.birthMonth != null
        ? String(user.birthMonth)
        : "";
  const currentDay =
    birthDay !== null
      ? birthDay
      : user?.birthDay != null
        ? String(user.birthDay)
        : "";
  const currentIntro = intro !== null ? intro : (user?.intro ?? "");
  const currentOptOut =
    aiMemoryOptOut !== null ? aiMemoryOptOut : (user?.aiMemoryOptOut ?? false);
  const currentMemory =
    longTermMemory !== null ? longTermMemory : (user?.longTermMemory ?? "");

  async function handleSave(extra?: {
    clearShortTermMemory?: boolean;
    clearGameRecords?: boolean;
    clearTtsSettings?: boolean;
  }) {
    await withPending(setSaving, async () => {
      try {
        const parsedMonth = currentMonth.trim()
          ? Number.parseInt(currentMonth.trim(), 10)
          : null;
        const parsedDay = currentDay.trim()
          ? Number.parseInt(currentDay.trim(), 10)
          : null;

        const res = await fetch(`/api/admin/users/${userId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            birthMonth: parsedMonth,
            birthDay: parsedDay,
            intro: currentIntro.trim() || null,
            aiMemoryOptOut: currentOptOut,
            longTermMemory: currentMemory,
            ...extra,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(body?.error ?? "사용자 데이터를 저장하지 못했어요.");
          return;
        }
        setBirthMonth(null);
        setBirthDay(null);
        setIntro(null);
        setAiMemoryOptOut(null);
        setLongTermMemory(null);
        await mutate(body, { revalidate: false });
        onSaved();
        notifySaved("사용자 데이터를 저장했어요.", null);
      } catch (err) {
        notifyApiError(err, "사용자 데이터를 저장하지 못했어요.");
      }
    });
  }

  async function handlePurgeUser() {
    await withPending(setPurging, async () => {
      try {
        const res = await fetch(`/api/admin/users/${userId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          toast.error(body?.error ?? "사용자 개인정보를 초기화하지 못했어요.");
          return;
        }
        onSaved();
        onOpenChange(false);
        toast.success(`${userId} 사용자의 개인 데이터를 모두 초기화했어요`);
      } catch (err) {
        notifyApiError(err, "사용자 개인정보를 초기화하지 못했어요.");
      }
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[88svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              사용자 데이터 편집{" "}
              <span className="font-mono text-muted-foreground">{userId}</span>
            </DialogTitle>
            <DialogDescription>
              사용자의 프로필 정보와 AI 장기 기억(MEMORY.md 마크다운)을
              수정하거나 초기화해요.
            </DialogDescription>
          </DialogHeader>

          {isLoading && !user ? (
            <div className="space-y-3 py-4">
              <SkeletonCard className="h-24" />
              <SkeletonCard className="h-40" />
            </div>
          ) : error && !user ? (
            <WarningBox>
              사용자 정보를 불러오지 못했어요. ({error.message})
            </WarningBox>
          ) : user ? (
            <div className="space-y-5 py-2">
              <div className="grid grid-cols-2 gap-2 rounded-control bg-surface-2 p-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-muted-foreground">플레이리스트:</span>{" "}
                  <span className="font-bold tabular-nums">
                    {user.counts.playlists}개
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">게임 기록:</span>{" "}
                  <span className="font-bold tabular-nums">
                    {user.counts.gameRecords}건
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">TTS 설정:</span>{" "}
                  <span className="font-bold tabular-nums">
                    {user.counts.ttsSettings}개 서버
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">단기 기억:</span>{" "}
                  <span className="font-bold tabular-nums">
                    {user.shortTermTurns.length}턴
                  </span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="생일 (월 1~12)">
                  <Input
                    type="number"
                    min={1}
                    max={12}
                    value={currentMonth}
                    onChange={(e) => setBirthMonth(e.target.value)}
                    placeholder="비우면 미설정"
                  />
                </Field>
                <Field label="생일 (일 1~31)">
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={currentDay}
                    onChange={(e) => setBirthDay(e.target.value)}
                    placeholder="비우면 미설정"
                  />
                </Field>
              </div>

              <Field label="프로필 한 줄 소개 (최대 120자)">
                <Input
                  value={currentIntro}
                  maxLength={120}
                  onChange={(e) => setIntro(e.target.value)}
                  placeholder="프로필 카드에 표시되는 한 줄 소개"
                />
              </Field>

              <Field
                label="AI 기억 저장 설정"
                description="사용자가 AI 기억 저장을 껐는지 여부예요. 꺼져 있어도 기존에 저장된 기억은 아래에서 확인·수정할 수 있어요."
              >
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={currentOptOut}
                    onChange={(e) => setAiMemoryOptOut(e.target.checked)}
                    className="h-4 w-4 rounded border-border"
                  />
                  <span>AI 기억 저장 끄기 (opt-out)</span>
                </label>
              </Field>

              <Field
                label="AI 장기 기억 (MEMORY.md)"
                description="## Facts, ## Preferences, ## Commitments 섹션 아래 `- 항목` 형식으로 저장돼요."
              >
                <Textarea
                  value={currentMemory}
                  onChange={(e) => setLongTermMemory(e.target.value)}
                  rows={10}
                  className="font-mono text-xs"
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-2 p-3">
                <div className="text-xs">
                  <p className="font-bold text-foreground">
                    세부 데이터 비우기
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={clearingAction === "shortTerm"}
                    disabled={saving || purging || clearingAction !== null}
                    onClick={() => void handleClearAction("shortTerm")}
                  >
                    단기 기억 비우기 ({user.shortTermTurns.length})
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={clearingAction === "gameRecords"}
                    disabled={saving || purging || clearingAction !== null}
                    onClick={() => void handleClearAction("gameRecords")}
                  >
                    게임 전적 초기화 ({user.counts.gameRecords})
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={purging}
                    disabled={saving || clearingAction !== null}
                    icon={<Trash2 size={14} />}
                    onClick={() => setConfirmPurgeOpen(true)}
                  >
                    개인 데이터 전체 초기화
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
              disabled={!user}
              onClick={() => void handleSave()}
            >
              저장하기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmPurgeOpen}
        title="개인 데이터 전체 초기화"
        confirmLabel="전체 초기화"
        loading={purging}
        onClose={() => setConfirmPurgeOpen(false)}
        onConfirm={() => {
          void handlePurgeUser().finally(() => setConfirmPurgeOpen(false));
        }}
      >
        사용자 <strong className="font-mono">{userId}</strong>의 프로필, 기억,
        전적 등 개인 데이터를 모두 삭제해요. 되돌릴 수 없어요.
      </ConfirmDialog>
    </>
  );
}
