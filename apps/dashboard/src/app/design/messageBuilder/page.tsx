import { notFound } from "next/navigation";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";

import { MessageBuilderDemo } from "./message-builder-demo";

export default function MessageBuilderPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <Container>
      <PageHeader title="메시지 빌더" description="레이아웃, 강조색, 미리보기를 한 컴포넌트로 묶은 시안이에요." />
      <Card padding="lg" className="max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none">
        <MessageBuilderDemo />
      </Card>
    </Container>
  );
}
