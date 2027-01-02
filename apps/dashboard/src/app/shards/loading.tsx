import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { SkeletonCard, SkeletonLine } from "@/components/ui/skeleton";

export default function ShardsLoading() {
	return (
		<Container>
			<span role="status" className="sr-only">
				샤드 정보를 불러오고 있어요...
			</span>

			<PageHeader title="시스템 상태" description="샤드 정보를 동기화하는 중이에요." />

			<div className="flex flex-col gap-6 sm:gap-8">
				<SkeletonCard lines={2} avatar={false} />

				<div className="space-y-4">
					<SkeletonLine width="8rem" height="h-7" />
					<SkeletonCard lines={3} avatar={false} />
				</div>

				<div className="space-y-4">
					<SkeletonLine width="6rem" height="h-7" />
					<SkeletonCard lines={4} avatar={false} />
				</div>

				<div className="space-y-4">
					<SkeletonLine width="12rem" height="h-7" />
					<div className="grid gap-6 md:grid-cols-2">
						<SkeletonCard lines={3} avatar={false} />
						<SkeletonCard lines={3} avatar={false} />
					</div>
				</div>
			</div>
		</Container>
	);
}
