"use client";

import type { EnrichedGuild } from "@/components/servers/guild-card.types";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { useCountUp } from "@/hooks/use-count-up";
import type { ProfileAttendance } from "@/lib/profile-stats";
import { useAuthedSWR } from "@/lib/swr";

function StreakGuild({ guildId }: { guildId: string }) {
  const { data } = useAuthedSWR<{ guilds: EnrichedGuild[] }>("/api/servers", "/profile");
  const name = data?.guilds.find((guild) => guild.id === guildId)?.name;
  return <p className="min-h-4 truncate text-xs text-muted-foreground">{name && `${name}에서 가장 길게 이어 가고 있어요.`}</p>;
}

function StreakCount({ streak }: { streak: number }) {
  const { ref, value } = useCountUp({ end: streak });
  return (
    <p className="text-xl font-bold tabular-nums text-foreground">
      <span ref={ref}>{Math.round(value).toLocaleString("ko-KR")}</span>
      <span className="ml-1 text-xs font-bold text-muted-foreground">일 연속</span>
    </p>
  );
}

export function AttendanceCard({ attendance }: { attendance: ProfileAttendance }) {
  return (
    <Card className="h-full min-h-24">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>출석</CardTitle>
          {attendance.checkedInToday ? (
            <Badge variant="success" size="sm">
              오늘 출석 완료
            </Badge>
          ) : (
            <Badge variant="secondary" size="sm">
              오늘 미출석
            </Badge>
          )}
        </div>
        <StreakCount streak={attendance.streak} />
        {attendance.guildId && <StreakGuild guildId={attendance.guildId} />}
      </CardHeader>
    </Card>
  );
}
