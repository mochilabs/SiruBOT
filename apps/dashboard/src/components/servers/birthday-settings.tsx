"use client";

import { useEffect, useRef, useState } from "react";
import {
  BIRTHDAY_SETTINGS_DEFAULTS,
  type BirthdaySettings as BirthdaySettingsData,
  DEFAULT_BIRTHDAY_CARD,
} from "@sirubot/utils/birthdayCelebration";
import type { GreetingConfig } from "@sirubot/utils/memberGreeting";

import { RoleSelect } from "@/components/discord/role-select";
import { Field } from "@/components/primitives/field";
import { TimePicker } from "@/components/ui/date-time-picker";
import { useGuildChannels, useGuildRoles } from "@/hooks/use-guild-settings";
import { type GreetingToggleField, sameGreetingConfig, toggleChanges } from "@/hooks/use-member-greeting";
import { toApiError, toError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, fetchWithSessionRetry, useGuildResource } from "@/lib/swr";

import { GREETING_CHANNEL_REASON, GreetingSection, isGreetingChannelMissing, useGreetingToggle } from "./member-greeting/greeting-section";
import { FeatureSection } from "./feature-layout";
import { FeaturePage } from "./feature-page";
import { ChannelListError, InfoBox } from "./settings-shared";

const fetcher = createApiFetcher<BirthdaySettingsData>("생일 축하 설정을 불러오지 못했어요.", { sessionRetry: true });

type BirthdayInput = Pick<BirthdaySettingsData, "card" | "sendTime" | "roleId">;

async function putBirthday(url: string, body: BirthdayInput, onUnauthorized: () => void): Promise<BirthdaySettingsData> {
  const res = await fetchWithSessionRetry(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const apiError = await toApiError(res, "생일 축하 설정을 저장하지 못했어요.");
    if (apiError.status === 401) onUnauthorized();
    throw apiError;
  }
  return (await res.json()) as BirthdaySettingsData;
}

export function BirthdaySettings({ guildId, visible, guildName }: { guildId: string; visible: boolean; guildName: string | null }) {
  const { data, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<BirthdaySettingsData>(guildId, "/birthday", { fetcher });
  const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId);
  const { roles } = useGuildRoles(guildId);

  const [card, setCard] = useState<GreetingConfig>(DEFAULT_BIRTHDAY_CARD);
  const [sendTime, setSendTime] = useState(BIRTHDAY_SETTINGS_DEFAULTS.sendTime);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const latestRef = useRef<BirthdaySettingsData | null>(null);
  const draftRef = useRef<BirthdayInput>({ card: DEFAULT_BIRTHDAY_CARD, sendTime: BIRTHDAY_SETTINGS_DEFAULTS.sendTime, roleId: null });
  const writeTailRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    latestRef.current = data ?? null;
  }, [data]);

  useEffect(() => {
    if (!data || touched) return;
    draftRef.current = { card: data.card, sendTime: data.sendTime, roleId: data.roleId };
    setCard(data.card);
    setSendTime(data.sendTime);
    setRoleId(data.roleId);
  }, [data, touched]);

  const saved = data?.card ?? DEFAULT_BIRTHDAY_CARD;
  const dirty = data !== undefined && (!sameGreetingConfig(card, data.card) || sendTime !== data.sendTime || roleId !== data.roleId);
  const waitingForChannel = isGreetingChannelMissing(card, saved);

  const enqueueWrite = <T,>(run: () => Promise<T>): Promise<T> => {
    const request = writeTailRef.current.then(run, run);
    writeTailRef.current = request.catch(() => undefined);
    return request;
  };

  const writeToggle = async (field: GreetingToggleField, value: boolean) => {
    const latest = latestRef.current;
    if (!latest) return;
    const changes = toggleChanges(latest.card, DEFAULT_BIRTHDAY_CARD, field, value);
    const next = await putBirthday(guildUrl, { card: { ...latest.card, ...changes }, sendTime: latest.sendTime, roleId: latest.roleId }, redirectToLogin);
    latestRef.current = next;
    await mutate(next, { revalidate: false });
    const prevCard = draftRef.current.card;
    const nextCard = { ...prevCard, ...(field === "useImage" ? { useImage: value, image: prevCard.image ?? changes.image ?? null } : { [field]: value }) };
    draftRef.current = { ...draftRef.current, card: nextCard };
    setCard(nextCard);
  };

  const writer = {
    commit: (field: GreetingToggleField, value: boolean) => enqueueWrite(() => writeToggle(field, value)),
    preview: (fields: Partial<GreetingConfig>) => {
      const nextCard = { ...draftRef.current.card, ...fields };
      draftRef.current = { ...draftRef.current, card: nextCard };
      setCard(nextCard);
    },
  };

  const markSaving = (next: boolean) => {
    savingRef.current = next;
    setSaving(next);
  };

  const patchCard = (next: GreetingConfig) => {
    if (savingRef.current) return;
    setTouched(true);
    draftRef.current = { ...draftRef.current, card: next };
    setCard(next);
  };

  const enabledToggle = useGreetingToggle({ kind: "birthday", field: "enabled", draft: card, saved, locked: saving, writer, onPatch: patchCard });

  const handleSave = async (): Promise<boolean> => {
    if (waitingForChannel) return false;
    markSaving(true);
    return enqueueWrite(async () => {
      const next = await putBirthday(guildUrl, draftRef.current, redirectToLogin);
      latestRef.current = next;
      await mutate(next, { revalidate: false });
      setTouched(false);
      return next;
    })
      .then((next) => {
        notifySaved("생일 축하 설정을 저장했어요.", next.card.enabled && next.activeFrom ? `${next.activeFrom}부터 축하해요.` : undefined);
        return true;
      })
      .catch((err: unknown) => {
        notifyApiError(err, "저장하지 못했어요.");
        return false;
      })
      .finally(() => markSaving(false));
  };

  return (
    <FeaturePage
      header={{
        title: "생일 축하",
        toggle: enabledToggle,
      }}
      loading={isLoading || (!data && !error)}
      error={error ? toError(error, "생일 축하 설정을 불러오지 못했어요.") : null}
      onRetry={() => void mutate()}
      saveBar={{ dirty, saving, onSave: handleSave, blockedReason: waitingForChannel ? GREETING_CHANNEL_REASON : undefined }}
    >
      {channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}

      <GreetingSection
        guild={{
          id: guildId,
          name: guildName,
          visible,
          channels,
        }}
        config={{
          kind: "birthday",
          draft: card,
          saved,
          saving,
          writer,
          onPatch: patchCard,
          onReset: () => patchCard({ ...DEFAULT_BIRTHDAY_CARD, enabled: card.enabled, channelId: card.channelId }),
        }}
      >
        <FeatureSection title="보내는 시각과 역할">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="보내는 시각 (한국 시간)" description="매일 이 시각에 그날 생일인 멤버를 모아서 한 번에 축하해요. 기본 09:00">
              {({ id, describedBy }) => (
                <TimePicker
                  id={id}
                  aria-describedby={describedBy}
                  value={sendTime}
                  disabled={saving}
                  onChange={(next) => {
                    setTouched(true);
                    draftRef.current = { ...draftRef.current, sendTime: next };
                    setSendTime(next);
                  }}
                />
              )}
            </Field>
            <Field label="생일 역할 (선택)" description="생일 당일에 주는 역할이에요. 다음 날 자동으로 거둬요. 봇 역할이 이 역할보다 위에 있어야 해요.">
              <RoleSelect
                roles={roles}
                noneLabel="역할을 주지 않아요"
                value={roleId ?? ""}
                disabled={saving}
                placeholder="역할을 선택해 주세요"
                onChange={(value) => {
                  setTouched(true);
                  const nextRoleId = value === "" ? null : value;
                  draftRef.current = { ...draftRef.current, roleId: nextRoleId };
                  setRoleId(nextRoleId);
                }}
              />
            </Field>
          </div>
        </FeatureSection>
      </GreetingSection>

      <InfoBox>
        <p>
          멤버가 <strong>/프로필</strong>의 내 프로필 꾸미기 또는 내 프로필 페이지에서 이 서버의 축하를 켠 경우에만 축하해요. 새로 켠 서버는 다음 날부터 시작하고, 2월 29일생은 평년에 2월 28일에 축하해요.
          서버를 나간 멤버는 건너뛰어요.
        </p>
      </InfoBox>
    </FeaturePage>
  );
}
