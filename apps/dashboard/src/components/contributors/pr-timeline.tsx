import { Card } from "@/components/ui/card";
import { formatKstDateTime, groupByWeek, type MergedPull, type PullKind, type PullWeek } from "@/lib/pull-timeline";
import type { Release } from "@/lib/releases";
import { cn } from "@/lib/utils";

const VISIBLE_WEEKS = 2;

const KIND: Record<PullKind, { label: string; dot: string }> = {
  feature: { label: "기능", dot: "bg-primary-control" },
  fix: { label: "수정", dot: "bg-foreground" },
  maintenance: { label: "유지보수", dot: "border-2 border-muted-foreground bg-background" },
  other: { label: "기타", dot: "bg-muted-foreground/50" },
};

const LEGEND: PullKind[] = ["feature", "fix", "maintenance"];

type Row = { at: string; pull: MergedPull } | { at: string; release: Release };

function weekRows(week: PullWeek, releases: Release[]): Row[] {
  const oldest = week.pulls[week.pulls.length - 1].mergedAt;
  const newest = week.pulls[0].mergedAt;
  return [
    ...week.pulls.map((pull) => ({ at: pull.mergedAt, pull })),
    ...releases.filter(({ publishedAt }) => publishedAt >= oldest && publishedAt <= newest).map((release) => ({ at: release.publishedAt, release })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

function WeekGroup({ week, releases }: { week: PullWeek; releases: Release[] }) {
  return (
    <section>
      <div className="flex items-center gap-3">
        <h3 className="shrink-0 text-sm font-bold text-foreground">{week.label}</h3>
        <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
          PR {week.pulls.length}개, {week.authors}명
        </p>
        <span className="h-px flex-1 bg-border-subtle" aria-hidden />
      </div>
      <ol className="mt-2 ml-1 border-l border-border-subtle">
        {weekRows(week, releases).map((row) =>
          "release" in row ? (
            <li key={row.release.tag} className="py-2 pl-5 text-xs font-semibold tabular-nums text-primary-text">
              {row.release.tag} 배포
            </li>
          ) : (
            <li key={row.pull.number} className="relative pl-3">
              <span className={cn("absolute top-4 -left-[5px] size-2.5 rounded-full", KIND[row.pull.kind].dot)} aria-hidden />
              <a
                href={row.pull.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block min-h-11 rounded-row px-2 py-2.5 transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="line-clamp-2 break-keep text-sm font-semibold text-foreground">{row.pull.title}</span>
                <span className="mt-1 block text-xs tabular-nums text-muted-foreground">
                  #{row.pull.number}, {KIND[row.pull.kind].label}, {row.pull.login}, {formatKstDateTime(row.pull.mergedAt)}
                </span>
              </a>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}

export function PrTimeline({ pulls, releases }: { pulls: MergedPull[]; releases: Release[] }) {
  const weeks = groupByWeek(pulls);
  const older = weeks.slice(VISIBLE_WEEKS);
  const olderCount = older.reduce((sum, week) => sum + week.pulls.length, 0);
  return (
    <Card padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-foreground">개발 타임라인</h2>
        <ul className="flex gap-3 text-2xs text-muted-foreground">
          {LEGEND.map((kind) => (
            <li key={kind} className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", KIND[kind].dot)} aria-hidden />
              {KIND[kind].label}
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-6">
        {weeks.slice(0, VISIBLE_WEEKS).map((week) => (
          <WeekGroup key={week.key} week={week} releases={releases} />
        ))}
      </div>
      {older.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">이전 PR {olderCount}개 보기</span>
            <span className="hidden group-open:inline">접기</span>
          </summary>
          <div className="mt-4 space-y-6">
            {older.map((week) => (
              <WeekGroup key={week.key} week={week} releases={releases} />
            ))}
          </div>
        </details>
      )}
    </Card>
  );
}
