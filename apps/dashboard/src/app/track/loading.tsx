import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { TrackListSkeleton } from "@/components/track";
import { SkeletonLine } from "@/components/ui/skeleton";

export default function TrackLoading() {
	return (
		<Container>
			<span role="status" className="sr-only">
				주간 인기 차트를 불러오고 있어요...
			</span>

			<PageHeader title="주간 인기 차트" description="최근 7일 동안 많이 들은 노래예요." />
			<div className="flex flex-col gap-6 sm:gap-8">
				<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
					<div className="w-full lg:w-80">
						<SkeletonLine height="h-12 sm:h-14" />
					</div>
					<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
						<SkeletonLine width="14rem" height="h-9" />
						<SkeletonLine width="10rem" height="h-5" />
					</div>
				</div>
				<TrackListSkeleton />
			</div>
		</Container>
	);
}
