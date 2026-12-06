"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { OhaasaHistoryResponse } from "@sirubot/utils/dataApiContract";
import { CalendarDays } from "lucide-react";
import useSWR from "swr";

import Container from "@/components/container";
import { ErrorPanel } from "@/components/error-panel";
import { PageHeader } from "@/components/layout/page-header";
import { PageSection } from "@/components/layout/page-section";
import { EmptyState } from "@/components/primitives/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { rankSeries, rankSigns, summarizeSign, ZODIAC_CODES } from "@/lib/ohaasa-history";
import { cn } from "@/lib/utils";
import { ZODIAC_KO } from "@/lib/zodiac";

import OhaasaLoading from "./loading";

// recharts is only needed for this chart, so keep it out of the first page load.
const RankHistoryChart = dynamic(() => import("@/components/ohaasa/rank-history-chart").then((m) => m.RankHistoryChart), {
  ssr: false,
  loading: () => <div className="h-60" />,
});

const PERIODS = [
  { days: 30, label: "30일" },
  { days: 90, label: "90일" },
  { days: 365, label: "1년" },
] as const;

function parseDays(value: string | null): number {
  const days = Number(value);
  return PERIODS.some((p) => p.days === days) ? days : 30;
}

function parseSign(value: string | null): string {
  return value && ZODIAC_CODES.includes(value) ? value : "01";
}

function formatAverage(average: number | null): string {
  return average === null ? "-" : `${average.toFixed(1)}위`;
}

function OhaasaContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const days = parseDays(searchParams.get("days"));
  const sign = parseSign(searchParams.get("sign"));

  const { data, error, isLoading, mutate } = useSWR<OhaasaHistoryResponse>(`/api/ohaasa/history?days=${days}`, {
    revalidateOnFocus: false,
  });

  const update = (key: "days" | "sign", value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set(key, value);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  if (!data && isLoading) return <OhaasaLoading />;

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1.5" role="group" aria-label="기간">
        {PERIODS.map((p) => (
          <Button
            key={p.days}
            variant={p.days === days ? "state-toggle" : "ghost"}
            size="sm"
            className="pointer-coarse:min-h-11"
            active={p.days === days}
            aria-pressed={p.days === days}
            onClick={() => update("days", String(p.days))}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <Select value={sign} onValueChange={(value: string | null) => value && update("sign", value)}>
        <SelectTrigger size="sm" aria-label="별자리" className="min-w-32 pointer-coarse:min-h-11">
          <SelectValue>{(value: string) => ZODIAC_KO[value] ?? value}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {ZODIAC_CODES.map((code) => (
            <SelectItem key={code} value={code}>
              {ZODIAC_KO[code]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  let body: React.ReactNode;
  if (!data) {
    body = <ErrorPanel title="운세 기록을 불러오지 못했어요" message={error?.message} onRetry={() => void mutate()} />;
  } else if (data.days.length === 0) {
    body = (
      <EmptyState
        icon={CalendarDays}
        title="아직 쌓인 기록이 없어요"
        description="매일 아침 오하아사 순위가 발표되면 여기에 하루씩 쌓여요."
      />
    );
  } else {
    const summary = summarizeSign(data.days, sign);
    const ranked = rankSigns(data.days);
    const best = ranked[0]?.average ?? 1;
    body = (
      <>
        <Card padding="lg" className="gap-5 max-sm:p-4">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-foreground">{summary.ko}</h2>
              <p className="text-sm text-muted-foreground">기록 {summary.days.toLocaleString("ko-KR")}일</p>
            </div>
            <dl className="flex gap-6 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">평균</dt>
                <dd className="text-lg font-semibold tabular-nums text-foreground">{formatAverage(summary.average)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">1위</dt>
                <dd className="text-lg font-semibold tabular-nums text-foreground">{summary.firsts}번</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">12위</dt>
                <dd className="text-lg font-semibold tabular-nums text-foreground">{summary.lasts}번</dd>
              </div>
            </dl>
          </div>
          <RankHistoryChart points={rankSeries(data.days, sign)} label={summary.ko} />
        </Card>

        <PageSection title="별자리별 평균 순위">
          <ol className="space-y-0.5">
            {ranked.map((item, index) => {
              const selected = item.code === sign;
              // Bar length: the best average fills the track, 12th place leaves it empty.
              const fill = item.average === null ? 0 : Math.max(0.04, (12 - item.average) / Math.max(1e-6, 12 - best));
              return (
                <li key={item.code}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => update("sign", item.code)}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-3 rounded-row px-3 py-2.5 text-left transition-colors duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
                      selected && "bg-surface-2",
                    )}
                  >
                    <span className="w-5 shrink-0 text-right text-sm font-medium tabular-nums text-muted-foreground">{index + 1}</span>
                    <span className={cn("w-24 shrink-0 text-sm", selected ? "font-semibold text-foreground" : "text-foreground/80")}>
                      {item.ko}
                    </span>
                    <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                      <span
                        className={cn("block h-full rounded-full", selected ? "bg-primary-control" : "bg-foreground/25")}
                        style={{ width: `${Math.min(1, fill) * 100}%` }}
                      />
                    </span>
                    <span className="w-14 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{formatAverage(item.average)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </PageSection>
      </>
    );
  }

  return (
    <Container>
      <PageHeader title="오하아사 순위 기록" description="아사히 TV 오하아사의 별자리 순위를 날마다 모아 둔 기록이에요." />
      <div className="flex flex-col gap-6 sm:gap-8">
        {toolbar}
        {body}
      </div>
    </Container>
  );
}

export default function OhaasaPage() {
  return (
    <Suspense fallback={<OhaasaLoading />}>
      <OhaasaContent />
    </Suspense>
  );
}
