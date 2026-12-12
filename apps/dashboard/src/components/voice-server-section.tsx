"use client";

import useSWR from "swr";

import { NumberRoll } from "@/components/motion/primitives";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SkeletonLine } from "@/components/ui/skeleton";
import type { PublicVoiceServerSummary } from "@/lib/voice-server-stats";

export function VoiceServerSection() {
	const { data, isLoading } = useSWR<PublicVoiceServerSummary>("/api/voice-servers", {
		refreshInterval: 15000,
		dedupingInterval: 5000,
	});

	const sectionHeader = (
		<div>
			<h2 className="text-lg font-bold text-foreground">음성 서버</h2>
			<p className="text-sm text-muted-foreground">Lavalink 노드의 스트리밍 현황</p>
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
						<div className="space-y-2">
							<SkeletonLine width="6rem" />
							<SkeletonLine width="4rem" height="h-7" />
						</div>
					) : (
						<p className="text-sm text-muted-foreground">음성 서버 상태를 불러오지 못했어요.</p>
					)}
				</Card>
			</section>
		);
	}

	return (
		<section className="space-y-4">
			<Card padding="md" className="gap-5">
				<div className="flex flex-wrap items-start justify-between gap-3">
					{sectionHeader}
					<Badge variant={data.nodeCount > 0 ? "secondary" : "warning"}>
						{data.nodeCount > 0 ? `노드 ${data.nodeCount}개` : "노드 없음"}
					</Badge>
				</div>

				<dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
					<div className="min-w-0">
						<dt className="text-xs text-muted-foreground">접속 중인 플레이어</dt>
						<dd className="text-2xl font-bold tabular-nums text-foreground"><NumberRoll value={data.totalPlayers} /></dd>
					</div>
					<div className="min-w-0">
						<dt className="text-xs text-muted-foreground">재생 중</dt>
						<dd className="text-2xl font-bold tabular-nums text-foreground"><NumberRoll value={data.totalPlaying} /></dd>
					</div>
				</dl>
			</Card>
		</section>
	);
}
