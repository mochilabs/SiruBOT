import { Badge, badgeToneClasses } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatKstDate } from "@/lib/pull-timeline";
import type { Release, ReleaseKind } from "@/lib/releases";
import { cn } from "@/lib/utils";

const VISIBLE = 6;

const KIND: Record<ReleaseKind, { label: string; tone: keyof typeof badgeToneClasses }> = {
  major: { label: "메이저", tone: "primary" },
  minor: { label: "마이너", tone: "info" },
  patch: { label: "패치", tone: "secondary" },
  maintenance: { label: "유지보수", tone: "outline" },
  preview: { label: "미리보기", tone: "warning" },
};

function ReleaseRows({ releases }: { releases: Release[] }) {
  return (
    <ul className="divide-y divide-border-subtle">
      {releases.map((release) => (
        <li key={release.tag}>
          <a
            href={release.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block min-h-11 px-5 py-3 transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2">
              <span className={cn("truncate font-semibold tabular-nums text-foreground", release.kind === "major" ? "text-base" : "text-sm")}>
                {release.tag}
              </span>
              {release.kind && (
                <Badge variant={KIND[release.kind].tone} size="sm" className="shrink-0">
                  {KIND[release.kind].label}
                </Badge>
              )}
              <time dateTime={release.publishedAt} className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                {formatKstDate(release.publishedAt)}
              </time>
            </span>
            {release.summary && <span className="mt-1 block truncate text-xs text-muted-foreground">{release.summary}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ReleaseList({ releases }: { releases: Release[] }) {
  const older = releases.slice(VISIBLE);
  return (
    <Card padding="none" className="gap-0">
      <h2 className="border-b border-border-subtle px-5 py-4 text-base font-bold text-foreground">릴리스</h2>
      <ReleaseRows releases={releases.slice(0, VISIBLE)} />
      {older.length > 0 && (
        <details className="group border-t border-border-subtle">
          <summary className="flex min-h-11 cursor-pointer list-none items-center px-5 py-3 text-sm font-semibold text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">이전 릴리스 {older.length}개 보기</span>
            <span className="hidden group-open:inline">접기</span>
          </summary>
          <div className="border-t border-border-subtle">
            <ReleaseRows releases={older} />
          </div>
        </details>
      )}
    </Card>
  );
}
