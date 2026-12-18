"use client";

import { useState } from "react";
import { PartyPopper } from "lucide-react";

import { EmptyState } from "@/components/primitives/empty-state";
import type { EnrichedGuild } from "@/components/servers/guild-card.types";
import { GuildIcon } from "@/components/servers/guild-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { useAuthedSWR } from "@/lib/swr";

export function BirthdayAnnounceCard({ hasBirthday }: { hasBirthday: boolean }) {
  const guilds = useAuthedSWR<{ guilds: EnrichedGuild[] }>("/api/servers", "/profile");
  const saved = useAuthedSWR<{ guildIds: string[] }>("/api/profile/birthday-guilds", "/profile");
  const [pendingId, setPendingId] = useState<string | null>(null);

  const installed = (guilds.data?.guilds ?? []).filter((guild) => guild.isInstalled);
  const enabledIds = new Set(saved.data?.guildIds ?? []);
  const loading = guilds.isLoading || saved.isLoading;

  const toggle = async (guildId: string, enabled: boolean) => {
    setPendingId(guildId);
    try {
      const res = await fetch(`/api/servers/${guildId}/birthday/optin`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error ?? "설정 저장 실패");
      }
      await saved.mutate(
        (current) => {
          const next = new Set(current?.guildIds ?? []);
          if (enabled) next.add(guildId);
          else next.delete(guildId);
          return { guildIds: [...next] };
        },
        { revalidate: false },
      );
      toast.success(enabled ? "생일 축하 수신 켜짐" : "생일 축하 수신 꺼짐");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "설정 저장 실패");
    } finally {
      setPendingId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>생일 축하 받기</CardTitle>
        <CardDescription className="text-xs leading-tight">
          서버별 생일 축하 수신{!hasBirthday && " · 생일 등록 필요"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <Skeleton className="h-11 w-full" />
        ) : guilds.error || saved.error ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">서버 목록 불러오기 실패</p>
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
          <EmptyState size="sm" icon={PartyPopper} title="봇이 있는 서버 없음" />
        ) : (
          installed.map((guild) => (
            <div key={guild.id} className="flex items-center gap-x-3 border-b border-border-subtle py-2 last:border-b-0">
              <GuildIcon guild={guild} className="h-8 w-8 text-sm" />
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">{guild.name}</span>
              <Switch
                checked={enabledIds.has(guild.id)}
                disabled={pendingId !== null}
                onChange={(checked) => void toggle(guild.id, checked)}
                aria-label={`${guild.name}에서 생일 축하 받기`}
              />
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
