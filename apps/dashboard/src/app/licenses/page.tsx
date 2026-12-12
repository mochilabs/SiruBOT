import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { PageSection } from "@/components/layout/page-section";
import { LicenseList } from "@/components/licenses/license-list";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import licenseData from "@/generated/open-source-licenses.json";

export const metadata: Metadata = {
  title: "오픈소스 라이선스",
  description: "시루봇에 포함된 오픈소스 자산과 코드 의존성 전체 라이선스 고지예요.",
};

interface LicenseEntry {
  name: string;
  license: string;
  source: string;
  sourceLabel: string;
  usage: string;
  note?: string;
}

const bundledAssets: LicenseEntry[] = [
  {
    name: "Pretendard Variable",
    license: "SIL Open Font License 1.1",
    source: "https://github.com/orioncactus/pretendard",
    sourceLabel: "orioncactus/pretendard",
    usage: "대시보드 UI 폰트 (한글, 영문)",
  },
  {
    name: "Pretendard JP Variable",
    license: "SIL Open Font License 1.1",
    source: "https://github.com/orioncactus/pretendard",
    sourceLabel: "orioncactus/pretendard",
    usage: "일본어 한자 폴백 폰트 (대시보드 폴백, 카드 렌더 공용)",
  },
  {
    name: "Black Han Sans",
    license: "SIL Open Font License 1.1",
    source: "https://github.com/zesstype/Black-Han-Sans",
    sourceLabel: "zesstype/Black-Han-Sans",
    usage: "대시보드 큰 제목 폰트",
  },
  {
    name: "Twemoji",
    license: "CC-BY 4.0",
    source: "https://github.com/jdecked/twemoji",
    sourceLabel: "jdecked/twemoji",
    usage: "이모지 아트 (대시보드 이모지 폴백, 카드 렌더)",
    note: "Copyright Twitter, Inc and other contributors. CC-BY 4.0의 출처 고지는 이 페이지로 이행해요.",
  },
  {
    name: "twemoji-colr",
    license: "Apache License 2.0 (+ 아트는 CC-BY 4.0)",
    source: "https://github.com/mozilla/twemoji-colr",
    sourceLabel: "mozilla/twemoji-colr",
    usage: "Twemoji를 COLR/CPAL 컬러 폰트로 변환한 빌드 (TwemojiMozilla.ttf)",
  },
];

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
          count={bundledAssets.length}
          action={
            <p className="text-xs text-muted-foreground">
              npm 패키지가 아니라 레포에 파일로 포함돼요. 시루 캐릭터와 로고는 오픈소스가 아니에요.
            </p>
          }
        >
          <Card padding="none" className="gap-0">
            <ul className="divide-y divide-border-subtle">
              {bundledAssets.map((entry) => (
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
