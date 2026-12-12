import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { PageSection } from "@/components/layout/page-section";
import { BUNDLED_ASSETS } from "@/components/licenses/bundled-assets";
import { LicenseList } from "@/components/licenses/license-list";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import licenseData from "@/generated/open-source-licenses.json";
import { markdownAlternates } from "@/lib/markdown-twin";

export const metadata: Metadata = {
  title: "오픈소스 라이선스",
  description: "시루봇에 포함된 오픈소스 자산과 코드 의존성 전체 라이선스 고지예요.",
  alternates: markdownAlternates("/licenses"),
};

export default function LicensesPage() {
  return (
    <Container>
      <PageHeader
        title="오픈소스 라이선스"
        description="오픈소스 자산과 의존성을 고지해요."
      />
      <div className="flex flex-col gap-6 sm:gap-8">
        <PageSection
          title="임베디드 자산"
          count={BUNDLED_ASSETS.length}
          action={
            <p className="text-xs text-muted-foreground">
              npm 패키지가 아니라 레포에 파일로 포함돼요. 시루 캐릭터와 로고는 오픈소스가 아니에요.
            </p>
          }
        >
          <Card padding="none" className="gap-0">
            <ul className="divide-y divide-border-subtle">
              {BUNDLED_ASSETS.map((entry) => (
                <li key={entry.name} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <a
                      href={entry.source}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${entry.name} 원본 저장소 (${entry.sourceLabel})`}
                      className="inline-flex items-center gap-1.5 rounded-control text-sm font-bold text-foreground hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                    >
                      {entry.name}
                      <ExternalLink size={13} className="text-muted-foreground" aria-hidden />
                    </a>
                    <p className="mt-1 break-keep text-xs text-muted-foreground">{entry.usage}</p>
                    {entry.note && <p className="mt-1 break-keep text-xs text-muted-foreground">{entry.note}</p>}
                  </div>
                  <Badge variant="default" size="sm" className="shrink-0 self-start whitespace-normal">
                    {entry.license}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        </PageSection>

        <LicenseList entries={licenseData.entries} summary={licenseData.groupSummary} total={licenseData.total} />
      </div>
    </Container>
  );
}
