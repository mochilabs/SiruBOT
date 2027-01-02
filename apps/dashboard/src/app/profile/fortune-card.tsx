import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProfileHoroscope } from "@/lib/profile-stats";
import type { ZodiacInfo } from "@/lib/zodiac";

/** "20261014", "2026-10-14" or "2026/10/14" to "2026년 10월 14일"; anything else is shown as is. */
export function formatFortuneDate(date: string): string {
  return date.replace(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})$/, (_, year: string, month: string, day: string) =>
    `${year}년 ${Number(month)}월 ${Number(day)}일`,
  );
}

export function FortuneCard({ zodiac, fortune }: { zodiac: ZodiacInfo | null; fortune: ProfileHoroscope | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>오늘의 운세</CardTitle>
        <CardDescription>{zodiac ? `${zodiac.ko} 오늘의 별자리 운세` : "생일을 등록하면 오늘의 운세를 볼 수 있어요."}</CardDescription>
      </CardHeader>
      {zodiac && (
        <CardContent>
          {fortune?.content ? (
            <p className="whitespace-pre-line text-sm font-medium leading-relaxed text-foreground/90">
              {fortune.content.replaceAll("\t", "\n")}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">지금은 운세를 불러오지 못했어요. 잠시 후 다시 방문해 주세요.</p>
          )}
          {fortune && (
            <div className="mt-3 flex flex-wrap items-center gap-2 pt-3 text-xs font-medium text-muted-foreground">
              <Badge variant="default">{zodiac.ko}</Badge>
              {fortune.rank > 0 && <Badge variant="primary">{fortune.rank}위</Badge>}
              <span className="ml-auto tabular-nums">{formatFortuneDate(fortune.date)} 기준</span>
              {!fortune.translated && (
                <Badge variant="secondary" size="sm" title="(번역 대기, 일본어 원문)">
                  원문
                </Badge>
              )}
              <Link
                href={`/ohaasa?sign=${zodiac.code}`}
                className="rounded-sm text-primary-text underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                순위 기록
              </Link>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
