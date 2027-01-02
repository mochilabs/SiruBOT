import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { SupportingPaneLayout } from "@/components/layout/supporting-pane-layout";
import { Card } from "@/components/ui/card";
import { SkeletonLine } from "@/components/ui/skeleton";

export default function PlayerLoading() {
	return (
		<Container>
			<span role="status" className="sr-only">
				음악 플레이어를 불러오고 있어요...
			</span>

			<PageHeader title="음악 플레이어" />

			<SupportingPaneLayout
				className="items-start"
				supportLabel="곡 검색과 재생 기록"
				main={
					<Card padding="lg" className="gap-5">
						<SkeletonLine width="100%" height="h-14" className="sm:hidden" />
						<div className="flex items-center gap-4">
							<SkeletonLine width="96px" height="h-24" />
							<div className="flex-1 space-y-2">
								<SkeletonLine width="70%" height="h-6" />
								<SkeletonLine width="45%" height="h-4" />
							</div>
						</div>
						<SkeletonLine width="100%" height="h-2" />
						<SkeletonLine width="100%" height="h-11" />
					</Card>
				}
				support={
					<div className="flex min-w-0 flex-col gap-(--pane-gap) max-sm:hidden">
						<Card padding="lg">
							<SkeletonLine width="30%" height="h-5" />
							<SkeletonLine width="100%" height="h-10" />
						</Card>
						<Card padding="lg">
							<SkeletonLine width="100%" height="h-10" />
							{[0, 1, 2, 3, 4].map((row) => (
								<SkeletonLine key={row} width="100%" height="h-14" />
							))}
						</Card>
					</div>
				}
			/>
		</Container>
	);
}
