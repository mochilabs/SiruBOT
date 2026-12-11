"use client";

import { Ban, Network, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SkeletonLine } from "@/components/ui/skeleton";
import type { DataApiStatus } from "@/lib/data-api/types";
import { useAuthedSWR } from "@/lib/swr";

function hitRate(status: DataApiStatus): string {
    const hits = status.cache.redisHits + status.cache.memoryHits;
    const total = hits + status.cache.misses;
    if (total === 0) return "-";
    return `${Math.round((hits / total) * 100)}%`;
}

function upstreamTotals(status: DataApiStatus): { calls: number; errors: number } {
    return Object.values(status.routes).reduce(
        (acc, r) => ({ calls: acc.calls + r.upstreamCalls, errors: acc.errors + r.upstreamErrors }),
        { calls: 0, errors: 0 },
    );
}

export function DataApiSection() {
    const { data, isLoading } = useAuthedSWR<DataApiStatus>("/api/data-api", null, {
        config: {
            refreshInterval: 15000,
            dedupingInterval: 5000,
        },
    });

    const sectionHeader = (
        <div>
            <h2 className="text-lg font-bold text-foreground">데이터 게이트웨이</h2>
            <p className="text-sm text-muted-foreground">캐시와 외부 API 연동 상태</p>
        </div>
    );

    if (!data) {
        return (
            <section className="space-y-4">
                <Card padding="md" className="gap-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        {sectionHeader}
                    </div>
                    {isLoading ? (
                        <div className="grid gap-4 sm:grid-cols-3">
                            {[0, 1, 2].map((i) => (
                                <div key={i} className="space-y-2">
                                    <SkeletonLine width="4rem" />
                                    <SkeletonLine width="5rem" height="h-7" />
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">데이터 게이트웨이 상태를 불러오지 못했어요.</p>
                    )}
                </Card>
            </section>
        );
    }

    const totals = upstreamTotals(data);
    const errors = data.playback.recentErrors.slice(-5).reverse();
    const healthy = data.ok && data.redis;

    const metrics = [
        { label: "캐시 적중률", value: hitRate(data), detail: `${data.cache.redisHits + data.cache.memoryHits}회 적중` },
        { label: "외부 호출", value: totals.calls.toLocaleString(), detail: `오류 ${totals.errors.toLocaleString()}회` },
        { label: "재생 요청", value: Object.values(data.playback.counts).reduce((sum, count) => sum + count, 0).toLocaleString(), detail: "누적 이벤트" },
    ];

    return (
        <section className="space-y-4">
            <Card padding="md" className="gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    {sectionHeader}
                    <Badge variant={healthy ? "success" : "warning"}>
                        {healthy ? "정상" : data.ok ? "메모리 모드" : "확인 필요"}
                    </Badge>
                </div>

                <dl className="grid gap-4 sm:grid-cols-3">
                    {metrics.map(({ label, value, detail }) => (
                        <div key={label} className="min-w-0">
                            <dt className="text-xs text-muted-foreground">{label}</dt>
                            <dd className="truncate text-2xl font-bold tabular-nums text-foreground">{value}</dd>
                            <dd className="truncate text-xs text-muted-foreground/70">{detail}</dd>
                        </div>
                    ))}
                </dl>

                <div className="flex flex-col gap-3 border-t border-border-subtle pt-5">
                <h3 className="text-sm font-semibold text-foreground">최근 재생 오류</h3>
                {errors.length > 0 ? (
                    <ul className="space-y-2 text-sm">
                        {errors.map((e, i) => {
                            const isNode = e.type === "node_disconnect" || e.type === "node_error";
                            const detail = isNode
                                ? [e.type === "node_disconnect" ? "연결 끊김" : "노드 오류", e.reason, e.count > 1 ? `${e.count}회 보고` : null]
                                : [e.trackAuthor, e.reason ?? `오류 ${e.consecutiveErrors}회`];
                            return (
                                <li key={`${e.at}-${i}`} className="flex min-w-0 items-start gap-2">
                                    {isNode ? (
                                        <Network className="h-3.5 w-3.5 text-destructive shrink-0" aria-hidden />
                                    ) : e.type === "playback_abort" ? (
                                        <Ban className="h-3.5 w-3.5 text-destructive shrink-0" aria-hidden />
                                    ) : (
                                        <TriangleAlert className="h-3.5 w-3.5 text-warning shrink-0" aria-hidden />
                                    )}
                                    <span className="min-w-0 break-words text-muted-foreground">
                                        <span className="font-medium text-foreground">
                                            {isNode ? `음성 서버 ${e.nodeId ?? "알 수 없음"}` : e.trackTitle ?? "알 수 없는 곡"}
                                        </span>
                                        {detail.filter(Boolean).map((part) => `, ${part}`).join("")}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <p className="text-sm text-muted-foreground">최근 재생 오류가 없어요.</p>
                )}
                </div>
            </Card>
        </section>
    );
}
