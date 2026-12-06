"use client";

import { type ReactNode, useEffect } from "react";
import Link from "next/link";
import { Radio } from "lucide-react";

import { EmptyState } from "@/components/primitives/empty-state";
import { PanelError, PanelHeader } from "@/components/servers/settings-shared";
import { Card } from "@/components/ui/card";
import { SkeletonLine } from "@/components/ui/skeleton";
import { toError } from "@/lib/api-error";
import { useMiniPlayerStore } from "@/store/use-mini-player-store";

import { FilterPanel } from "./filter-panel";
import { QueueList } from "./live-queue-list";
import { LyricsPanel } from "./lyrics-panel";
import { NowPlaying } from "./now-playing-card";
import { useLivePlayer } from "./use-live-player";

function LivePanel({ children, compact = false, leading }: { children: ReactNode; compact?: boolean; leading?: ReactNode }) {
  return (
    <Card
      padding="lg"
      className={`gap-5 overflow-visible sm:gap-6 sm:p-6${compact ? " max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none" : " max-sm:p-4"}`}
    >
      {!compact && (
        <PanelHeader icon={<Radio className="h-5 w-5" />} title="라이브" description="지금 재생 중인 곡과 대기열을 실시간으로 확인해요." />
      )}
      {leading}
      {children}
    </Card>
  );
}

function LiveLoading({ compact, leading }: { compact: boolean; leading?: ReactNode }) {
  return (
    <LivePanel compact={compact} leading={leading}>
      <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Radio size={14} /> 라이브 상태를 불러오는 중...
      </div>
      <div className="space-y-2">
        <SkeletonLine width="65%" height="h-5" />
        <SkeletonLine width="40%" height="h-4" />
        <SkeletonLine width="100%" height="h-2" />
      </div>
      </div>
    </LivePanel>
  );
}

function LiveEmpty({ detail, compact, leading }: { detail?: string; compact: boolean; leading?: ReactNode }) {
  return (
    <LivePanel compact={compact} leading={leading}>
      <EmptyState
        icon={Radio}
        title="지금은 재생 정보가 없어요"
        description={
          detail ??
          "봇이 이 서버에서 음악을 재생하면 여기에 실시간 상태가 표시돼요."
        }
      />
    </LivePanel>
  );
}

export default function PlayerLiveTab({
  guildId,
  compact = false,
  leading,
  visible = true,
}: {
  guildId: string;
  compact?: boolean;
  leading?: ReactNode;
  /** false while the tab is hidden: pauses the stream/polling but keeps drafts alive. */
  visible?: boolean;
}) {
  return <LivePlayerSession key={guildId} guildId={guildId} compact={compact} leading={leading} visible={visible} />;
}

function LivePlayerSession({ guildId, compact, leading, visible }: { guildId: string; compact: boolean; leading?: ReactNode; visible: boolean }) {
  const { data, player, receivedAt, mode, connected, unavailable, showStaleNotice, streamHasData, error, isLoading, mutate } =
    useLivePlayer(guildId, visible);
  const setMiniGuild = useMiniPlayerStore((state) => state.setGuildId);
  useEffect(() => setMiniGuild(guildId), [guildId, setMiniGuild]);

  if (error && (mode === "polling" || !streamHasData)) {
    const apiError = toError(error, "라이브 상태를 불러오지 못했어요.");
    return <LivePanel compact={compact} leading={leading}><PanelError error={apiError} onRetry={() => { void mutate(); }} /></LivePanel>;
  }
  if (mode === "polling" && isLoading) return <LiveLoading compact={compact} leading={leading} />;
  if (!data) return <LiveLoading compact={compact} leading={leading} />;
  if (!player) {
    return (
      <LiveEmpty
        leading={leading}
        compact={compact}
        detail={
          data.hub.subscribed
            ? undefined
            : "상태 허브가 Redis에 연결되지 않았어요. 관리자에게 문의해 주세요."
        }
      />
    );
  }

  return (
    <LivePanel compact={compact}>
      {showStaleNotice && (
        <p role="status" className="rounded-control bg-warning/5 px-3 py-2 text-xs font-medium text-warning">
          마지막으로 확인한 재생 정보예요. 연결을 확인하는 동안 재생 제어는 사용할 수 없어요.
        </p>
      )}
      {leading}
      <NowPlaying
        state={player}
        receivedAt={receivedAt}
        connected={connected}
        mode={mode}
        guildId={guildId}
        flat={!compact}
      />
      <LyricsPanel
        state={player}
        receivedAt={receivedAt}
        guildId={guildId}
        unavailable={unavailable}
      />
      <FilterPanel
        state={player}
        guildId={guildId}
        unavailable={unavailable}
      />
      <QueueList
        state={player}
        guildId={guildId}
        unavailable={unavailable}
      />
      {!compact && (
        <p className="text-xs text-muted-foreground">
          컨트롤러 명령은 봇이 음성 채널에 들어가 있을 때만 적용돼요. 검색, 재생, 기록은{" "}
          <Link
            href={`/player/${guildId}`}
            className="font-semibold text-primary-text hover:underline"
          >
            음악 플레이어 페이지
          </Link>
          에서 할 수 있어요.
        </p>
      )}
    </LivePanel>
  );
}
