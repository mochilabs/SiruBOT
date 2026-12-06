import { PageHeader } from "@/components/layout/page-header";
import { SERVERS_GRID_CLASS } from "@/components/servers/guild-card";
import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonCircle, SkeletonLine } from "@/components/ui/skeleton";

export function ServersGridSkeleton({ count = 4, rows = 4 }: { count?: number; rows?: number }) {
	return (
		<div className="flex flex-col gap-6 sm:gap-8" aria-busy="true" aria-live="polite">
			<div className="space-y-4">
				<SkeletonLine width="10rem" height="h-7" />
				<div className={SERVERS_GRID_CLASS}>
					{Array.from({ length: count }).map((_, index) => (
						<Card key={index} padding="none" className="flex-row items-center gap-3 p-4 sm:flex-col sm:items-stretch sm:gap-4 sm:p-5">
							<div className="flex min-w-0 flex-1 items-center gap-3 sm:flex-none">
								<SkeletonCircle size="h-10 w-10 shrink-0 sm:h-12 sm:w-12" />
								<SkeletonLine width="60%" height="h-5" />
							</div>
							<div className="flex shrink-0 items-center gap-2">
								<Skeleton className="h-11 w-11 rounded-control sm:h-10 sm:w-auto sm:flex-1" />
								<Skeleton className="h-11 w-11 rounded-control sm:h-10 sm:w-auto sm:flex-1" />
							</div>
						</Card>
					))}
				</div>
			</div>
			<div className="space-y-4 max-sm:hidden">
				<SkeletonLine width="9rem" height="h-7" />
				<div>
					{Array.from({ length: rows }).map((_, index) => (
						<div key={index} className="flex items-center gap-3 px-3 py-2.5">
							<SkeletonCircle size="h-8 w-8 shrink-0" />
							<SkeletonLine width="40%" height="h-4" />
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

export function ServersPageSkeleton() {
	return (
		<>
			<PageHeader title="어떤 서버로 갈까요?" description="관리할 서버를 고르거나 새로 초대해 주세요">
				<Skeleton className="h-10 w-full rounded-control lg:w-72" />
			</PageHeader>

			<ServersGridSkeleton />
		</>
	);
}
