"use client";

import { useMemo, useState } from "react";
import { Mic } from "lucide-react";

import { EmptyState } from "@/components/primitives/empty-state";
import type { EnrichedGuild } from "@/components/servers/guild-card.types";
import { GuildIcon } from "@/components/servers/guild-icon";
import { type SearchableOption,SearchableSelect } from "@/components/servers/searchable-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type { TtsVoiceOption } from "@/lib/data-api/tts";
import { useAuthedSWR } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

/** SearchableSelect가 빈 문자열을 미선택으로 취급하므로 별도 센티넬 값 사용 */
const AUTO = "__auto__";

export function TtsVoiceCard() {
  const guilds = useAuthedSWR<{ guilds: EnrichedGuild[] }>("/api/servers", "/profile");
  const voices = useAuthedSWR<{ items: TtsVoiceOption[] }>("/api/profile/tts-voices", "/profile");
  const saved = useAuthedSWR<{ voices: Record<string, string> }>("/api/profile/tts", "/profile");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(AUTO);
  const [pending, setPending] = useState(false);

  const catalog = voices.data?.items;
  const savedId = saved.data?.voices[editingId ?? ""];
  const keepId = editingId ? (draft === AUTO ? savedId : draft) : undefined;
  const options = useMemo<SearchableOption[]>(
    () => [
      { value: AUTO, label: "자동 (글 언어에 맞춰 선택)" },
      ...(catalog ?? [])
        .filter((voice) => voice.available || voice.id === keepId)
        .map((voice) => ({
          value: voice.id,
          label: `${voice.name}${voice.languages.length > 0 ? `, ${voice.languages.join(", ")}` : ""}${voice.credit ? ` · ${voice.credit}` : ""}${voice.available ? "" : " (지금 사용할 수 없어요)"}`,
          group: voice.id.startsWith("lab:") ? "내가 만든 목소리" : voice.backend || "기타",
        })),
    ],
    [catalog, keepId],
  );
  const voiceOf = (id: string | undefined) => (id ? catalog?.find((voice) => voice.id === id) : undefined);
  const labelOf = (id: string | undefined) => {
    if (!id) return null;
    const voice = voiceOf(id);
    if (!voice) return id;
    return `${voice.name}${voice.available ? "" : " (지금 사용할 수 없어요)"}`;
  };

  const installed = (guilds.data?.guilds ?? []).filter((guild) => guild.isInstalled);
  const loading = guilds.isLoading || saved.isLoading;

  const startEditing = (guildId: string) => {
    setDraft(saved.data?.voices[guildId] ?? AUTO);
    setEditingId(guildId);
  };

  const save = async (guildId: string) => {
    const voice = draft === AUTO ? null : draft;
    return await withPending(setPending, async () => {
      try {
        const res = await fetch(`/api/servers/${guildId}/tts`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ voice }),
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(payload?.error ?? "음성을 저장하지 못했어요.");
        }
        await saved.mutate(
          (current) => {
            const map = { ...(current?.voices ?? {}) };
            if (voice) map[guildId] = voice;
            else delete map[guildId];
            return { voices: map };
          },
          { revalidate: false },
        );
        toast.success(voice ? "읽어주는 목소리를 바꿨어요." : "읽어주는 목소리를 자동으로 돌렸어요.");
        setEditingId(null);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "음성을 저장하지 못했어요.");
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>읽어주는 목소리</CardTitle>
        <CardDescription className="text-xs leading-tight" title="서버마다 다른 목소리로 읽을 수 있어요. 반영까지 최대 1분 걸려요.">서버별 목소리</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <Skeleton className="h-11 w-full" />
        ) : guilds.error || saved.error ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">서버 목록과 현재 음성 설정을 불러오지 못했어요.</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void guilds.mutate();
                void saved.mutate();
              }}
            >
              다시 시도
            </Button>
          </div>
        ) : installed.length === 0 ? (
          <EmptyState size="sm" icon={Mic} title="시루봇이 있는 서버가 없어요" />
        ) : voices.error ? (
          <p className="text-sm text-muted-foreground">음성 목록을 불러오지 못했어요.</p>
        ) : (
          installed.map((guild) => {
            const editing = editingId === guild.id;
            const current = labelOf(saved.data?.voices[guild.id]);
            const credit = voiceOf(saved.data?.voices[guild.id])?.credit;
            return (
              <div key={guild.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border-subtle py-2 last:border-b-0">
                <GuildIcon guild={guild} className="h-8 w-8 text-sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">{guild.name}</span>
                {editing ? (
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1 sm:justify-end">
                    <div className="min-w-0 flex-1 sm:max-w-72">
                      <SearchableSelect
                        options={options}
                        value={draft}
                        onChange={setDraft}
                        searchable
                        searchPlaceholder="음성 검색..."
                        disabled={pending}
                      />
                    </div>
                    <Button variant="ghost" size="sm" disabled={pending} onClick={() => setEditingId(null)}>
                      취소
                    </Button>
                    <Button variant="primary" size="sm" loading={pending} onClick={() => void save(guild.id)}>
                      저장
                    </Button>
                  </div>
                ) : (
                  <>
                    <span className="flex min-w-0 flex-col">
                      <span className={current ? "truncate text-sm font-medium text-foreground/90" : "text-sm text-muted-foreground"}>
                        {current ?? "자동"}
                      </span>
                      {credit ? <span className="truncate text-xs text-muted-foreground">{credit}</span> : null}
                    </span>
                    <Button variant="secondary" size="sm" className="shrink-0" onClick={() => startEditing(guild.id)}>
                      변경
                    </Button>
                  </>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
