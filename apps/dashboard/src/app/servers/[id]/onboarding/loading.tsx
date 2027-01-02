import Container from "@/components/container";
import { Skeleton } from "@/components/ui/skeleton";

export default function ServerOnboardingLoading() {
  return (
    <Container>
      <div role="status" aria-label="불러오고 있어요" className="mx-auto flex w-full max-w-xl flex-col gap-6 pt-4 sm:pt-8">
        <Skeleton className="mx-auto h-2 w-24 rounded-full" />
        <Skeleton className="h-40 w-full rounded-card" />
      </div>
    </Container>
  );
}
