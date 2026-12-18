import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { SkeletonCard, SkeletonLine } from "@/components/ui/skeleton";

export default function OhaasaLoading() {
  return (
    <Container>
      <span role="status" className="sr-only">
        운세 기록을 불러오는 중
      </span>
      <PageHeader title="오하아사 순위 기록" description="아사히 TV 오하아사의 별자리 순위를 날마다 모아 둔 기록이에요." />
      <div className="flex flex-col gap-6 sm:gap-8">
        <SkeletonLine width="18rem" height="h-9" />
        <SkeletonCard lines={6} avatar={false} />
        <div className="space-y-4">
          <SkeletonLine width="10rem" height="h-7" />
          <SkeletonCard lines={6} avatar={false} />
        </div>
      </div>
    </Container>
  );
}
