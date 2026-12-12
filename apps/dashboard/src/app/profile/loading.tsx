import Container from "@/components/container";
import { SkeletonCard, SkeletonCircle, SkeletonLine } from "@/components/ui/skeleton";

// ProfileHeader와 ProfileView 카드 배치를 그대로 따라 그려서, 불러온 뒤에 자리가 튀지 않게 해요.
export default function ProfileLoading() {
  return (
    <Container>
      <div role="status" aria-busy="true" aria-label="프로필을 불러오는 중">
        <div className="mb-8 flex items-center gap-4 sm:gap-6">
          <SkeletonCircle size="size-20 shrink-0" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="space-y-2">
              <SkeletonLine width="4rem" height="h-4" />
              <SkeletonLine width="12rem" height="h-9 sm:h-10 lg:h-12" className="max-w-full" />
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <SkeletonLine width="7rem" height="h-5" />
              <SkeletonLine width="6rem" height="h-5" />
              <SkeletonLine width="8rem" height="h-5" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 expanded:grid-cols-2">
          <SkeletonCard lines={3} avatar={false} />
          <SkeletonCard lines={3} avatar={false} />
          <SkeletonCard lines={3} avatar={false} />
          <SkeletonCard lines={3} avatar={false} />
          <SkeletonCard lines={2} avatar={false} className="expanded:col-span-2" />
          <SkeletonCard lines={2} avatar={false} className="expanded:col-span-2" />
          <SkeletonCard lines={5} avatar={false} className="expanded:col-span-2" />
        </div>
        <span className="sr-only">프로필을 불러오는 중이에요.</span>
      </div>
    </Container>
  );
}
