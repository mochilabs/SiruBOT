import type { Metadata } from "next";
import Link from "next/link";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { TERMS_SECTIONS, TERMS_UPDATED } from "@/lib/legal-content";
import { markdownAlternates } from "@/lib/markdown-twin";

export const metadata: Metadata = {
  title: "이용약관",
  description: "시루봇 서비스 이용약관이에요.",
  alternates: markdownAlternates("/terms"),
};

export default function TermsPage() {
  return (
    <Container>
      <PageHeader title="이용약관" description="시루봇 서비스 이용약관이에요. 아래 내용을 확인해 주세요." />
      <div className="flex flex-col gap-6 sm:gap-8">
        <Card padding="none" className="gap-0 divide-y divide-border-subtle">
        {TERMS_SECTIONS.map((section) => (
          <section key={section.title} className="grid gap-2 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:gap-8">
            <h2 className="break-keep text-base font-bold text-foreground lg:col-span-3">{section.title}</h2>
            <div className="lg:col-span-9">
            <p className="max-w-prose break-keep text-sm font-medium leading-relaxed text-muted-foreground">
              {section.description}
            </p>
            {section.link ? (
              <Link href={section.link.href} className="mt-3 inline-block text-sm font-semibold text-primary-text hover:underline">
                {section.link.label}
              </Link>
            ) : null}
            </div>
          </section>
        ))}
        </Card>
        <p className="text-xs font-medium text-muted-foreground">최종 업데이트: {TERMS_UPDATED}</p>
      </div>
    </Container>
  );
}
