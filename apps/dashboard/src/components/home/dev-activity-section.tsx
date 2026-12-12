import { ArrowUpRight } from "lucide-react";

import { CommitHeatmapGrid } from "@/components/contributors/commit-heatmap-grid";
import { CommitTicker } from "@/components/home/commit-ticker";
import { fetchCommitActivity, fetchRecentCommits, REPO } from "@/lib/commit-activity";

export async function DevActivitySection() {
	const [weeks, commits] = await Promise.all([fetchCommitActivity().catch(() => null), fetchRecentCommits().catch(() => [])]);
	if (!weeks && commits.length === 0) return null;

	return (
		<section className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
					<div>
						<h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl">지금도 계속 만들고 있어요</h2>
						<p className="mt-2 break-keep text-sm font-medium text-muted-foreground sm:text-base">실제 GitHub 커밋과 개발 활동이 그대로 반영돼요.</p>
					</div>
					<a
						href={`https://github.com/${REPO}`}
						target="_blank"
						rel="noopener noreferrer"
						className="inline-flex min-h-11 shrink-0 items-center gap-1 self-start rounded-control text-sm font-bold text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:self-auto"
					>
						GitHub에서 보기
						<ArrowUpRight size={16} aria-hidden />
					</a>
				</div>
				{commits.length > 0 && (
					<div className="mt-6">
						<CommitTicker commits={commits} />
					</div>
				)}
				{weeks && (
					<div className="mt-6">
						<CommitHeatmapGrid weeks={weeks} />
					</div>
				)}
			</div>
		</section>
	);
}
