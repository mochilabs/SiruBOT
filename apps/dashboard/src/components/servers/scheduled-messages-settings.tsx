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
import { CalendarClock, Trash2 } from "lucide-react";
import useSWR from "swr";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { Field } from "@/components/primitives/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { createApiFetcher } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

import { FeatureAdvanced, FeatureScreen, FeatureSection } from "./feature-layout";
import { ChannelListError, FEATURE_CARD_CLASS, InfoBox, PanelError, PanelHeader, PanelLoading, SaveBar } from "./settings-shared";

interface ScheduledMessagesPayload {
  items: ScheduledMessageItem[];
  settings: ScheduledMessageSettings;
}

const fetcher = createApiFetcher<ScheduledMessagesPayload>(
  "예약 메시지를 불러오지 못했어요.",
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
  if (!res.ok) throw await toApiError(res, "설정을 저장하지 못했어요.");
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
  const base = `/api/servers/${guildId}/scheduled-messages`;
  const { data, error, isLoading, mutate } = useSWR<ScheduledMessagesPayload>(base, fetcher);
  const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);

  const [channelId, setChannelId] = useState("");
  const [content, setContent] = useState("");
  const [runAt, setRunAt] = useState(defaultRunAt);
  const [repeat, setRepeat] = useState<ScheduledMessageRepeat>("none");
  const [creating, setCreating] = useState(false);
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
        notifyApiError(err, "저장에 실패했어요.");
        return false;
      },
    );
    if (result) notifySaved("상한과 간격을 저장했어요.");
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
        if (!res.ok) throw await toApiError(res, "예약하지 못했어요.");
        setContent("");
        setRepeat("none");
        setRunAt(defaultRunAt());
        await mutate();
        toast.success("예약했어요.");
      } catch (err) {
        setFormError(toError(err, "예약하지 못했어요.").message);
      }
    });
  }, [base, channelId, content, runAt, repeat, mutate]);

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    await withPending(setDeleting, async () => {
      try {
        const res = await fetch(`${base}/${deleteTarget.seriesId}`, { method: "DELETE" });
        if (!res.ok) throw await toApiError(res, "예약을 지우지 못했어요.");
        setDeleteTarget(null);
        await mutate();
        toast.success("예약을 지웠어요.");
      } catch (err) {
        notifyApiError(err, "삭제에 실패했어요.");
      }
    });
  }, [base, deleteTarget, mutate]);

  if (isLoading || (!data && !error)) return <PanelLoading label="예약 메시지 불러오는 중..." />;
  if (error) return <PanelError error={toError(error, "예약 메시지를 불러오지 못했어요.")} onRetry={() => void mutate()} />;
  if (!data || !limitForm) return <PanelLoading label="예약 메시지 불러오는 중..." />;

  return (
    <Card padding="lg" className={FEATURE_CARD_CLASS}>
      <FeatureScreen>
        <PanelHeader
          icon={<CalendarClock className="h-5 w-5" />}
          title="예약 메시지"
          description="정해진 시각에 채널로 메시지를 보내요. 한 번만 보내거나 매일, 매주, 매월 반복할 수 있어요."
        />

        <FeatureSection title={`예약 목록 ${data.items.length}/${settings?.maxActive}`}>
          {data.items.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">예약된 메시지가 없어요. 아래 새 예약에서 만들 수 있어요.</p>
          ) : (
            <ul>
              {data.items.map((item) => (
                <li key={item.seriesId} className="flex items-start justify-between gap-3 border-b border-border-subtle py-3 last:border-b-0">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                      <Badge size="sm" variant={STATUS_BADGE[item.status].variant}>
                        {STATUS_BADGE[item.status].label}
                      </Badge>
                      <span>{item.runAt}</span>
                      <span>{item.repeat}</span>
                      <span>#{channels?.find((c) => c.id === item.channelId)?.name ?? item.channelId}</span>
                    </div>
                    <p className="break-words text-sm text-foreground">{snippet(item.content, 120)}</p>
                    {item.status === "failed" && item.lastError && (
                      <p className="text-xs font-medium text-destructive">이유: {snippet(item.lastError, 160)}</p>
                    )}
                  </div>
                  <Button variant="icon" size="icon-sm" aria-label="예약 삭제" onClick={() => setDeleteTarget(item)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </FeatureSection>

        <FeatureSection title="새 예약">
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
                placeholder="채널을 선택해 주세요"
              />
            )}
          </Field>
          <Field
            label="메시지"
            description={`@everyone, @here는 쓸 수 없어요. 사용자와 역할 멘션은 그대로 보내요. (${content.length}/${SCHEDULED_MESSAGE_CONTENT_MAX})`}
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
            <Field label="반복" description="매주/매월 반복은 위 일시의 요일과 날짜를 따라요.">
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
        </FeatureSection>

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

        <InfoBox>
          <p>
            봇에게 보낼 채널의 보기와 메시지 보내기 권한이 필요해요. 보내지 못하면 두 번 더 다시 시도하고, 그래도 안 되면 만든 사람에게 DM으로 알려요.
            Discord에서는 <strong>/공지</strong> 명령으로도 만들고 지울 수 있어요.
          </p>
        </InfoBox>

        <ConfirmDialog
          open={deleteTarget !== null}
          title="예약 삭제"
          confirmLabel="삭제하기"
          loading={deleting}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete()}
        >
          {deleteTarget ? <>{deleteTarget.runAt} 예약({deleteTarget.repeat})을 지울까요? 반복 예약이면 이후 회차도 모두 사라져요.</> : null}
        </ConfirmDialog>

        <SaveBar dirty={limits.dirty} saving={limits.saving} onSave={handleSaveLimits} onDiscard={limits.reset} />
      </FeatureScreen>
    </Card>
  );
}
