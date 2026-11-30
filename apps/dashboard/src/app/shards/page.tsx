"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { RadioTower, ShieldCheck } from "lucide-react";
import useSWR from "swr";

import Container from "@/components/container";
import { DataApiSection } from "@/components/data-api-section";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/primitives/empty-state";
import { ProcessCard } from "@/components/process-card";
import { ShardStats } from "@/components/shard-stats";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { SkeletonCard } from "@/components/ui/skeleton";
import { VoiceServerSection } from "@/components/voice-server-section";
import type { ShardsResponse } from "@/lib/shard-api";

import ShardsLoading from "./loading";

// recharts(약 105KB gzip)는 이 차트에서만 쓰여서, 페이지 첫 로딩에서 빼고 따로 불러와요.
const VoiceServerHistory = dynamic(() => import("@/components/voice-server-history").then((m) => m.VoiceServerHistory), {
    ssr: false,
    loading: () => <SkeletonCard lines={4} avatar={false} />,
});

export default function ShardsPage() {
    const { data: session } = useSession();
    const isAdmin = Boolean(session?.user?.isAdmin);

    const { data, error, isLoading, isValidating, mutate } = useSWR<ShardsResponse>("/api/shards", {
        refreshInterval: 11000,
        revalidateOnFocus: true,
        dedupingInterval: 2000,
    });

    // 최초 로드 실패 시에만 에러 페이지로 넘기고, 폴링 실패 시에는 마지막 데이터를 유지
    const initialLoadFailed = (error || (data && "error" in data)) && !data;
    if (initialLoadFailed && !isValidating) {
        throw new Error("샤드 매니저와 연결하지 못했어요. 서버가 점검 중이거나 오프라인 상태일 수 있어요.", {
            cause: error ?? data
        });
    }

    const pollFailed = Boolean(error || (data && "error" in data)) && Boolean(data);

    if (isLoading || !data) return <ShardsLoading />;
    const { processes, stats } = data;

    return (
        <Container>
            <div className="relative overflow-visible">
                <PageHeader
                    title="시스템 상태"
                    description={
                        pollFailed
                            ? "동기화 실패 · 마지막 정보를 표시하는 중이에요."
                            : isValidating
                              ? "샤드 정보를 동기화하는 중이에요."
                              : "시루봇 서버의 상태를 실시간으로 확인할 수 있어요."
                    }
                >
                    <div className="flex flex-wrap items-center gap-2">
                        {pollFailed && (
                            <>
                                <Badge variant="warning" dot>
                                    동기화 실패 · 마지막 정보를 표시하는 중
                                </Badge>
                                <button
                                    type="button"
                                    onClick={() => mutate()}
                                    className="text-sm font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-control px-2 py-1"
                                >
                                    다시 시도
                                </button>
                            </>
                        )}
                        {isAdmin && (
                            <Link
                                href="/admin"
                                className={buttonVariants({ variant: "secondary", size: "sm" })}
                            >
                                <ShieldCheck size={14} />
                                <span>봇 관리자 패널</span>
                            </Link>
                        )}
                    </div>
                </PageHeader>
                <div className="grid gap-8">
                    <section>
                        <ShardStats stats={stats} />
                    </section>

                    {isAdmin && <DataApiSection />}

                    <VoiceServerSection />

                    <VoiceServerHistory />

                    <section className="space-y-8">
                        <div className="flex items-center gap-6">
                            <h2 className="text-lg font-bold text-foreground">
                                연동된 프로세스 <span className="text-primary-text ml-1">({processes.length})</span>
                            </h2>
                            <div className="h-px flex-1 bg-border-subtle" />
                        </div>

                        {processes.length === 0 ? (
                            <EmptyState
                                icon={RadioTower}
                                title="지금은 활성화된 피드가 없어요."
                                description="샤드 매니저로부터의 생존 신호를 기다리고 있어요."
                            />
                        ) : (
                            <div className="grid gap-8 md:grid-cols-2">
                                {processes.map((process, index) => (
                                    <ProcessCard key={process.wsId} process={process} index={index} />
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </Container>
    );
}