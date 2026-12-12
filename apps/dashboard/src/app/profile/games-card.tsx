import { EmptyState } from "@/components/primitives/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProfileGamesStats } from "@/lib/profile-stats";

export function GamesCard({ games }: { games: ProfileGamesStats }) {
  const { rps, guessBest } = games;
  return (
    <Card>
      <CardHeader>
        <CardTitle>게임 전적</CardTitle>
      </CardHeader>
      <CardContent>
        {rps || guessBest != null ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-medium text-foreground/90">
            <span>
              가위바위보{" "}
              <span className="font-bold tabular-nums">{rps ? `${rps.wins}승 ${rps.losses}패 ${rps.draws}무` : "-"}</span>
              {rps && rps.bestStreak >= 2 && <span className="ml-1 text-muted-foreground">(최고 {rps.bestStreak}연승)</span>}
            </span>
            <span>
              숫자맞히기 최고 기록{" "}
              <span className="font-bold tabular-nums">{guessBest != null ? `${guessBest}번` : "-"}</span>
            </span>
            {(games.rpsSampled || games.guessSampled) && <span className="text-xs text-muted-foreground">(최근 기록 기준)</span>}
          </div>
        ) : (
          <EmptyState size="sm" title="아직 게임 기록이 없어요." description="디스코드에서 가위바위보 한 판으로 시작할 수 있어요." />
        )}
      </CardContent>
    </Card>
  );
}
