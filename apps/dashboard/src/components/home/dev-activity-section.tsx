import { CommitHeatmapGrid } from "@/components/contributors/commit-heatmap-grid";
import { CommitTicker } from "@/components/home/commit-ticker";
import { fetchCommitActivity, fetchRecentCommits, REPO } from "@/lib/commit-activity";

export async function DevActivitySection() {
	const [weeks, commits] = await Promise.all([fetchCommitActivity().catch(() => null), fetchRecentCommits().catch(() => [])]);
	if (!weeks && commits.length === 0) return null;

	return (
		<section className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
				<h2 className="break-keep text-2xl font-black tracking-[-0.035em] text-foreground sm:text-4xl">지금도 계속 만들고 있어요.</h2>
				<a
					href={`https://github.com/${REPO}`}
					target="_blank"
					rel="noopener noreferrer"
					className="mt-4 inline-flex min-h-11 items-center text-base font-bold text-primary-text underline-offset-4 hover:underline"
				>
					GitHub에서 보기
				</a>
				{commits.length > 0 && (
					<div className="mt-4">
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
