"use client";

import { useCallback, useState } from "react";
import {
  SCHEDULED_MESSAGE_CONTENT_MAX,
  SCHEDULED_MESSAGE_MAX_ACTIVE_LIMIT,
  SCHEDULED_MESSAGE_MIN_INTERVAL_LIMIT,
  SCHEDULED_MESSAGE_REPEAT_LABELS,
  SCHEDULED_MESSAGE_REPEATS,
  type ScheduledMessageRepeat,
  type ScheduledMessageSettings,
} from "@sirubot/utils/scheduledMessage";
import { CalendarClock, Plus, Trash2 } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { Field } from "@/components/primitives/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useResourceForm } from "@/hooks/use-resource-form";
import { toApiError, toError } from "@/lib/api-error";
import { kstNow } from "@/lib/date-time";
import { notifyApiError, notifySaved } from "@/lib/notify";
import type { ScheduledMessageItem } from "@/lib/scheduled-messages";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

import { CollectionAddPanel, CollectionEmpty, CollectionList, CollectionRow, CollectionSection } from "./feature-collection";
import { FeatureAdvanced } from "./feature-layout";
import { FeaturePage } from "./feature-page";
import { ChannelListError } from "./settings-shared";

interface ScheduledMessagesPayload {
  items: ScheduledMessageItem[];
  settings: ScheduledMessageSettings;
}

const fetcher = createApiFetcher<ScheduledMessagesPayload>(
  "예약 메시지 불러오기 실패",
  { sessionRetry: true },
);

const STATUS_BADGE = {
  pending: { label: "대기", variant: "secondary" },
  running: { label: "보내는 중", variant: "info" },
  failed: { label: "실패", variant: "danger" },
} as const;

interface LimitForm {
  maxActive: string;
  minIntervalMinutes: string;
}

function toLimitForm(settings: ScheduledMessageSettings): LimitForm {
  return { maxActive: String(settings.maxActive), minIntervalMinutes: String(settings.minIntervalMinutes) };
}

async function putLimits(base: string, form: LimitForm): Promise<ScheduledMessageSettings> {
  const res = await fetch(`${base}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ maxActive: Number(form.maxActive), minIntervalMinutes: Number(form.minIntervalMinutes) }),
  });
  if (!res.ok) throw await toApiError(res, "설정 저장 실패");
  return (await res.json()) as ScheduledMessageSettings;
}

function defaultRunAt(): string {
  return kstNow(10);
}

function snippet(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export function ScheduledMessagesSettings({ guildId }: { guildId: string }) {
  const { data, error, mutate, guildUrl: base } = useGuildResource<ScheduledMessagesPayload>(
    guildId,
    "/scheduled-messages",
    { fetcher },
  );
  const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);

  const [channelId, setChannelId] = useState("");
  const [content, setContent] = useState("");
  const [runAt, setRunAt] = useState(defaultRunAt);
  const [repeat, setRepeat] = useState<ScheduledMessageRepeat>("none");
  const [creating, setCreating] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ScheduledMessageItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const settings = data?.settings;
  const limits = useResourceForm<LimitForm, ScheduledMessageSettings>({
    data: settings,
    map: toLimitForm,
    save: async (form) => {
      const saved = await putLimits(base, form);
      await mutate((current) => (current ? { ...current, settings: saved } : current), { revalidate: false });
      return saved;
    },
  });
  const limitForm = limits.form;

  const handleSaveLimits = useCallback(async (): Promise<boolean> => {
    const result = await limits.submit().then(
      () => true,
      (err: unknown) => {
        notifyApiError(err, "저장 실패");
        return false;
      },
    );
    if (result) notifySaved("상한 및 간격 저장됨");
    return result;
  }, [limits]);

  const handleCreate = useCallback(async () => {
    setFormError(null);
    if (!channelId) return setFormError("보낼 채널을 선택해 주세요.");
    if (!content.trim()) return setFormError("메시지 내용을 입력해 주세요.");
    await withPending(setCreating, async () => {
      try {
        const res = await fetch(base, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channelId, content, runAt: runAt.replace("T", " "), repeat }),
        });
        if (!res.ok) throw await toApiError(res, "예약 실패");
        setContent("");
        setRepeat("none");
        setRunAt(defaultRunAt());
        setShowAdd(false);
        await mutate();
        toast.success("예약됨");
      } catch (err) {
        setFormError(toError(err, "예약 실패").message);
      }
    });
  }, [base, channelId, content, runAt, repeat, mutate]);

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    await withPending(setDeleting, async () => {
      try {
        const res = await fetch(`${base}/${deleteTarget.seriesId}`, { method: "DELETE" });
        if (!res.ok) throw await toApiError(res, "예약 삭제 실패");
        setDeleteTarget(null);
        await mutate();
        toast.success("예약 삭제됨");
      } catch (err) {
        notifyApiError(err, "삭제 실패");
      }
    });
  }, [base, deleteTarget, mutate]);

  const header = {
    icon: <CalendarClock className="h-5 w-5" />,
    title: "예약 메시지",
    description: "지정 시각 채널 메시지 자동 발송",
    action: (
      <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setShowAdd(true)}>
        예약 추가
      </Button>
    ),
  };

  if (!data || !limitForm) {
    return (
      <FeaturePage
        header={header}
        loading={!error}
        error={error ? toError(error, "예약 메시지 불러오기 실패") : null}
        onRetry={() => void mutate()}
      >
        {null}
      </FeaturePage>
    );
  }

  return (
    <FeaturePage header={header} saveBar={{ dirty: limits.dirty, saving: limits.saving, onSave: handleSaveLimits, onDiscard: limits.reset }}>
        <CollectionAddPanel open={showAdd} onOpenChange={setShowAdd} title="예약 추가">
          <Field label="보낼 채널">
            {channelsError ? (
              <ChannelListError error={channelsError} onRetry={reloadChannels} />
            ) : (
              <ChannelSelect
                channels={channels}
                value={channelId}
                onChange={setChannelId}
                types={CHANNEL_TYPE_GROUP.chat}
                disabled={creating}
                placeholder="채널 선택"
              />
            )}
          </Field>
          <Field
            label="메시지"
            description={`@everyone·@here 사용 불가 (${content.length}/${SCHEDULED_MESSAGE_CONTENT_MAX})`}
          >
            {({ id }) => (
              <Textarea
                id={id}
                value={content}
                maxLength={SCHEDULED_MESSAGE_CONTENT_MAX}
                onChange={(event) => setContent(event.target.value)}
                disabled={creating}
                rows={4}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="일시 (한국 시간)" description="지금부터 1분 뒤 ~ 1년 안">
              {({ id, describedBy }) => (
                <DateTimePicker
                  id={id}
                  aria-describedby={describedBy}
                  value={runAt}
                  onChange={setRunAt}
                  min={kstNow(1)}
                  max={kstNow(60 * 24 * 365)}
                  disabled={creating}
                />
              )}
            </Field>
            <Field label="반복" description="선택 일시의 요일·날짜 기준">
              <Select
                value={repeat}
                disabled={creating}
                onValueChange={(value) => {
                  if ((SCHEDULED_MESSAGE_REPEATS as readonly string[]).includes(value as string)) setRepeat(value as ScheduledMessageRepeat);
                }}
              >
                <SelectTrigger className="w-full" aria-label="반복">
                  <SelectValue>{(value) => SCHEDULED_MESSAGE_REPEAT_LABELS[value as ScheduledMessageRepeat] ?? "한 번"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SCHEDULED_MESSAGE_REPEATS.map((item) => (
                    <SelectItem key={item} value={item}>
                      {SCHEDULED_MESSAGE_REPEAT_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {formError && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {formError}
            </p>
          )}
          <Button variant="primary" size="md" loading={creating} onClick={() => void handleCreate()}>
            예약하기
          </Button>
        </CollectionAddPanel>

        <CollectionSection
          title="예약 목록"
          count={`${data.items.length}/${settings?.maxActive}`}
          footer="봇에 채널 보기·메시지 보내기 권한 필요"
        >
          {data.items.length === 0 ? (
            <CollectionEmpty
              icon={CalendarClock}
              title="예약된 메시지 없음"
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setShowAdd(true)}>
                  예약 추가
                </Button>
              }
            />
          ) : (
            <CollectionList>
              {data.items.map((item) => (
                <CollectionRow
                  key={item.seriesId}
                  title={snippet(item.content, 80)}
                  badges={
                    <Badge size="sm" variant={STATUS_BADGE[item.status].variant}>
                      {STATUS_BADGE[item.status].label}
                    </Badge>
                  }
                  meta={`${item.runAt} · ${item.repeat} · #${channels?.find((c) => c.id === item.channelId)?.name ?? item.channelId}`}
                  actions={
                    <Button variant="icon" size="sm" aria-label="예약 삭제" icon={<Trash2 size={14} />} onClick={() => setDeleteTarget(item)} />
                  }
                >
                  {item.status === "failed" && item.lastError && (
                    <p className="text-xs font-medium text-destructive">이유: {snippet(item.lastError, 160)}</p>
                  )}
                </CollectionRow>
              ))}
            </CollectionList>
          )}
        </CollectionSection>

        <FeatureAdvanced>
          <h4 className="text-sm font-bold text-foreground">상한과 간격</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="활성 예약 상한" description={`서버당 동시에 둘 수 있는 예약 수 (1~${SCHEDULED_MESSAGE_MAX_ACTIVE_LIMIT}, 기본 25)`}>
              {({ id }) => (
                <Input
                  id={id}
                  type="number"
                  min={1}
                  max={SCHEDULED_MESSAGE_MAX_ACTIVE_LIMIT}
                  value={limitForm.maxActive}
                  onChange={(event) => limits.patch({ maxActive: event.target.value })}
                  disabled={limits.saving}
                />
              )}
            </Field>
            <Field label="같은 채널 최소 간격(분)" description={`1~${SCHEDULED_MESSAGE_MIN_INTERVAL_LIMIT}, 기본 10`}>
              {({ id }) => (
                <Input
                  id={id}
                  type="number"
                  min={1}
                  max={SCHEDULED_MESSAGE_MIN_INTERVAL_LIMIT}
                  value={limitForm.minIntervalMinutes}
                  onChange={(event) => limits.patch({ minIntervalMinutes: event.target.value })}
                  disabled={limits.saving}
                />
              )}
            </Field>
          </div>
        </FeatureAdvanced>

        <ConfirmDialog
          open={deleteTarget !== null}
          title="예약 삭제"
          confirmLabel="삭제하기"
          loading={deleting}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete()}
        >
          {deleteTarget ? <>{deleteTarget.runAt} 예약({deleteTarget.repeat})을 삭제해요. 반복 예약이면 이후 회차도 모두 삭제돼요.</> : null}
        </ConfirmDialog>

    </FeaturePage>
  );
}
