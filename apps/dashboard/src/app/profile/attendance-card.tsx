"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { useCountUp } from "@/hooks/use-count-up";
import type { ProfileAttendance } from "@/lib/profile-stats";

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
              오늘 미출석, /출석
            </Badge>
          )}
        </div>
        <StreakCount streak={attendance.streak} />
      </CardHeader>
    </Card>
  );
}
