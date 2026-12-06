import Link from "next/link";
import { notFound } from "next/navigation";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";

import { UsageDemos } from "./usage-demos";
import { USAGES } from "./usages";

export default function MessageBuilderUsagePage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <Container>
      <PageHeader title="메시지 빌더 사용처" description="메시지를 보내는 기능 6곳에 빌더를 붙인 시안이에요." />
      <nav aria-label="사용처" className="mb-6 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {USAGES.map((usage) => (
          <Link key={usage.id} href={`#${usage.id}`} className="text-muted-foreground transition-colors duration-fast hover:text-foreground">
            {usage.title}
          </Link>
        ))}
        <Link href="/design/messageBuilder" className="text-primary-text">
          빌더 단독 보기
        </Link>
      </nav>
      <Card padding="lg" className="max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none">
        <UsageDemos />
      </Card>
    </Container>
  );
}
