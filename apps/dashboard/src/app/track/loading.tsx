import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { TrackListSkeleton } from "@/components/track";

export default function TrackLoading() {
	return (
		<Container>
			<span role="status" className="sr-only">
				주간 인기 차트를 불러오는 중...
			</span>

			<PageHeader title="주간 인기 차트" description="최근 7일 동안 많이 들은 노래예요." />
			<TrackListSkeleton />
		</Container>
	);
}
