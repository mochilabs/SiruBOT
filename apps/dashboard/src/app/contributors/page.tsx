import type { Metadata } from "next";
import Image from "next/image";
import { ArrowUpRight, Users } from "lucide-react";

import Container from "@/components/container";
import { CommitHeatmapGrid, CommitHeatmapLegend, type CommitWeek } from "@/components/contributors/commit-heatmap-grid";
import { ContributorStrip } from "@/components/contributors/contributor-strip";
import { OpenSourceNote } from "@/components/contributors/open-source-note";
import { PrTimeline } from "@/components/contributors/pr-timeline";
import { ReleaseList } from "@/components/contributors/release-list";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/primitives/empty-state";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchCommitActivity, type ReleaseChannel, REPO } from "@/lib/commit-activity";
import { fetchMergedPulls, formatKstDate } from "@/lib/pull-timeline";
import { fetchReleases } from "@/lib/releases";

export const metadata: Metadata = {
  title: "만든 사람들",
  description: "시루봇을 함께 만들어 나가는 모든 분을 소개해요.",
};

interface Contributor {
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
  type: string;
}

async function fetchContributors(): Promise<Contributor[]> {
  const all: Contributor[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(`https://api.github.com/repos/${REPO}/contributors?per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`contributors request failed: ${res.status}`);
    const batch = (await res.json()) as Contributor[];
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

// 좁은 카드에서 칸이 읽히도록 반년만 보여줘요.
const HEATMAP_WEEKS = 26;

const CHANNELS = [
  { value: "beta", label: "베타" },
  { value: "main", label: "정식" },
] as const;

function ChannelActivity({ weeks }: { weeks: CommitWeek[] | null }) {
  if (weeks === null) {
    return <p className="text-sm text-muted-foreground">GitHub에서 커밋 기록을 불러오지 못했어요. 잠시 후 새로고침해 주세요.</p>;
  }
  const total = weeks.reduce((sum, week) => sum + week.days.reduce((a, b) => a + b, 0), 0);

  return (
    <>
      <p className="text-xs tabular-nums text-muted-foreground">{total.toLocaleString()}커밋</p>
      <CommitHeatmapGrid weeks={weeks} compact />
    </>
  );
}

function CommitHeatmap({ channels }: { channels: Record<ReleaseChannel, CommitWeek[] | null> }) {
  return (
    <Card padding="lg">
      <Tabs defaultValue="beta">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-foreground">최근 6개월 커밋</h2>
          <TabsList aria-label="릴리스 채널">
            {CHANNELS.map(({ value, label }) => (
              <TabsTrigger key={value} value={value} className="pointer-coarse:min-h-11">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {CHANNELS.map(({ value }) => (
          <TabsContent key={value} value={value}>
            <ChannelActivity weeks={channels[value]?.slice(-HEATMAP_WEEKS) ?? null} />
          </TabsContent>
        ))}
      </Tabs>
      <div className="flex items-center gap-2 text-2xs text-muted-foreground">
        <span>적음</span>
        <CommitHeatmapLegend />
        <span>많음</span>
      </div>
    </Card>
  );
}

export default async function ContributorsPage() {
  const [fetched, betaWeeks, mainWeeks, pulls, releases] = await Promise.all([
    fetchContributors().catch((error) => {
      console.error("[contributors] GitHub 목록 조회 실패", error);
      return null;
    }),
    fetchCommitActivity("beta").catch(() => null),
    fetchCommitActivity("main").catch(() => null),
    fetchMergedPulls().catch(() => []),
    fetchReleases().catch(() => []),
  ]);

  const failed = fetched === null;
  const contributors = fetched ?? [];
  const totalContributions = contributors.reduce((sum, entry) => sum + entry.contributions, 0);
  const people = contributors.filter((entry) => entry.type !== "Bot");
  const current = releases.find((release) => release.kind !== "preview");

  return (
    <Container>
      <PageHeader
        title="만든 사람들"
        description="코드, 문서, 기획으로 시루봇을 함께 만드는 분들이에요."
      />

      {failed ? (
        <Card padding="lg" className="gap-3">
          <Users size={20} className="text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium text-foreground">만든 사람들 목록을 불러오지 못했어요.</p>
          <p className="text-sm text-muted-foreground">GitHub 상태나 네트워크를 확인한 뒤 새로고침해 주세요.</p>
          <a
            href={`https://github.com/${REPO}/graphs/contributors`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center text-sm font-semibold text-primary-text hover:underline"
          >
            GitHub에서 기여 그래프 보기
          </a>
        </Card>
      ) : contributors.length === 0 ? (
        <EmptyState
          title="아직 목록이 비어 있어요."
          description="첫 기여가 기록되면 여기에 소개돼요."
        />
      ) : (
        <div className="flex flex-col gap-6 sm:gap-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              {current && (
                <p className="text-sm text-muted-foreground">
                  <span className="mr-2 text-base font-bold tabular-nums text-foreground">{current.tag}</span>
                  {formatKstDate(current.publishedAt)} 배포
                </p>
              )}
              <a
                href={`https://github.com/${REPO}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1 rounded-control text-sm font-bold text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-fine:min-h-0"
              >
                GitHub에서 보기
                <ArrowUpRight size={16} aria-hidden />
              </a>
            </div>
            <dl className="flex flex-wrap gap-x-8 gap-y-3 border-y border-border-subtle py-4">
              {[
                { label: "함께한 사람", value: `${contributors.length}명` },
                ...(pulls.length > 0 ? [{ label: `${formatKstDate(pulls[pulls.length - 1].mergedAt).slice(5)} 이후 머지된 PR`, value: `${pulls.length}개` }] : []),
                ...(releases.length > 0 ? [{ label: "릴리스", value: `${releases.length}개` }] : []),
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="text-xs text-muted-foreground">{stat.label}</dt>
                  <dd className="mt-1 text-lg font-bold tabular-nums text-foreground">{stat.value}</dd>
                </div>
              ))}
            </dl>
            {people.length > 0 && <ContributorStrip contributors={people} />}
          </div>

          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start">
            {pulls.length > 0 && (
              <div className="order-2 min-w-0 lg:order-none lg:col-span-7 lg:col-start-1 lg:row-start-1">
                <PrTimeline pulls={pulls} releases={releases} />
              </div>
            )}
            <div className="contents lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
              <div className="min-w-0">
                <CommitHeatmap channels={{ beta: betaWeeks, main: mainWeeks }} />
              </div>
              {releases.length > 0 && (
                <div className="order-1 min-w-0 lg:order-none">
                  <ReleaseList releases={releases} />
                </div>
              )}
              <div className="order-3 min-w-0 lg:order-none">
              <Card padding="none" className="gap-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-5 py-4">
                  <h2 className="text-base font-bold text-foreground">
                    함께한 사람 {contributors.length}명
                  </h2>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    총 {totalContributions.toLocaleString()}번의 기여
                  </p>
                </div>
                <ul className="divide-y divide-border-subtle">
                  {contributors.map((contributor, index) => (
                    <li key={contributor.login}>
                      <a
                        href={contributor.html_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-14 items-center gap-3 px-5 py-3 transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground" aria-hidden>
                          {index + 1}
                        </span>
                        <Image
                          src={contributor.avatar_url}
                          alt={`${contributor.login} 프로필`}
                          width={32}
                          height={32}
                          className="size-8 shrink-0 rounded-full object-cover ring-2 ring-primary/10"
                          unoptimized
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-foreground" title={contributor.login}>
                          {contributor.login}
                        </span>
                        {contributor.type === "Bot" && (
                          <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-2xs font-semibold text-muted-foreground">
                            봇
                          </span>
                        )}
                        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                          {contributor.contributions.toLocaleString()}회
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </Card>
              </div>
            </div>
          </div>
        </div>
      )}

      <OpenSourceNote />
    </Container>
  );
}
