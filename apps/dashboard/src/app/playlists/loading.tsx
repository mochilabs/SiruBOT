import Container from "@/components/container";
import { ListDetailLayout } from "@/components/layout/list-detail-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { SkeletonLine } from "@/components/ui/skeleton";

export default function PlaylistsLoading() {
	return (
		<Container>
			<span role="status" className="sr-only">
				플레이리스트를 불러오는 중...
			</span>

			<PageHeader
				title="플레이리스트"
				description="내 플레이리스트를 만들고 곡 순서를 편집할 수 있어요."
			/>

			<ListDetailLayout
				listLabel="플레이리스트 목록 불러오는 중"
				compactView="list"
				list={
					<Card padding="md" className="space-y-3">
						<div className="flex items-center justify-between">
							<SkeletonLine width="6rem" height="h-5" />
							<SkeletonLine width="2rem" height="h-8" />
						</div>
						<SkeletonLine width="100%" height="h-9" />
						<div className="space-y-2 pt-1">
							{[0, 1, 2, 3].map((i) => (
								<SkeletonLine key={i} width="100%" height="h-11" />
							))}
						</div>
					</Card>
				}
				detail={
					<div className="flex flex-col gap-6 expanded:min-h-[500px]">
						<Card padding="md" className="space-y-3">
							<SkeletonLine width="14rem" height="h-7" />
							<SkeletonLine width="10rem" height="h-4" />
						</Card>
						<Card padding="none" className="flex-1 divide-y divide-border-subtle p-4">
							{[0, 1, 2, 3, 4].map((i) => (
								<div key={i} className="flex items-center gap-3 py-3">
									<SkeletonLine width="2.5rem" height="h-10" className="shrink-0" />
									<div className="min-w-0 flex-1 space-y-1.5">
										<SkeletonLine width="55%" height="h-4" />
										<SkeletonLine width="30%" height="h-3" />
									</div>
									<SkeletonLine width="3rem" height="h-4" className="shrink-0" />
								</div>
							))}
						</Card>
					</div>
				}
			/>
		</Container>
	);
}
