export interface LicenseEntry {
  name: string;
  license: string;
  source: string;
  sourceLabel: string;
  usage: string;
  note?: string;
}

export const BUNDLED_ASSETS: readonly LicenseEntry[] = [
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
