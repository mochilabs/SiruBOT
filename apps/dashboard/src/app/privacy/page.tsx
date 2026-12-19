import type { Metadata } from "next";
import Link from "next/link";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { PRIVACY_SECTIONS, PRIVACY_UPDATED } from "@/lib/legal-content";
import { markdownAlternates } from "@/lib/markdown-twin";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: "시루봇의 개인정보 수집, 이용, 보관 기준을 안내해요.",
  alternates: markdownAlternates("/privacy"),
};

export default function PrivacyPage() {
  return (
    <Container>
      <PageHeader title="개인정보처리방침" description="시루봇의 개인정보 수집, 이용, 보관 기준을 안내해요." />
      <div className="flex flex-col gap-6 sm:gap-8">
        <Card padding="none" className="gap-0 divide-y divide-border-subtle">
        {PRIVACY_SECTIONS.map((section) => (
          <section key={section.title} className="grid gap-2 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:gap-8">
            <h2 className="break-keep text-base font-bold text-foreground lg:col-span-3">{section.title}</h2>
            <div className="lg:col-span-9">
            <p className="max-w-prose break-keep text-sm font-medium leading-relaxed text-muted-foreground">
              {section.description}
            </p>
            </div>
          </section>
        ))}
        </Card>
        <p className="text-xs font-medium text-muted-foreground">
          본 방침은 서비스 특성에 따라 업데이트될 수 있으며, 중요한 변경 시 공식 Discord 서버나 GitHub 공지사항을 통해 안내해요.{" "}
          <Link href="/terms" className="font-semibold text-primary-text hover:underline">
            이용약관
          </Link>
          을 함께 확인해 주세요.
        </p>
        <p className="text-xs font-medium text-muted-foreground">최종 업데이트: {PRIVACY_UPDATED}</p>
      </div>
    </Container>
  );
}
