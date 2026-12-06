import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { SkeletonCard, SkeletonLine } from "@/components/ui/skeleton";

export default function ProfileLoading() {
  return (
    <Container>
      <div aria-busy="true">
        <PageHeader title="내 프로필" description="프로필을 불러오는 중이에요." />
        <div className="flex flex-col gap-6 sm:gap-8">
          <div className="grid gap-6 md:grid-cols-2">
            <SkeletonCard lines={2} avatar={false} />
            <SkeletonCard lines={2} avatar={false} />
            <SkeletonCard lines={3} avatar={false} className="md:col-span-2" />
            <SkeletonCard lines={2} avatar={false} className="md:col-span-2" />
          </div>
          <section className="space-y-4">
            <SkeletonLine width="6rem" height="h-7" />
            <div className="grid gap-4 sm:grid-cols-3">
              <SkeletonCard lines={2} avatar={false} />
              <SkeletonCard lines={2} avatar={false} />
              <SkeletonCard lines={2} avatar={false} />
            </div>
            <SkeletonCard lines={4} avatar={false} />
          </section>
        </div>
      </div>
    </Container>
  );
}
