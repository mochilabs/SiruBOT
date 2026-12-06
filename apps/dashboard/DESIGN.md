---
name: SiruBOT Dashboard
description: 디스코드 음악과 서버 관리를 위한 웹 대시보드. Mauve 중립색 위에 시루 핑크 한 가지를 쓰는 아이덴티티.
colors:
  # light / dark
  primary: "#ee6f8b / #f98aa0"
  primary-foreground: "#3a0f1e / #2a0b16"
  primary-control: "#ee6f8b / #f98aa0"
  primary-control-hover: "#e45f7d / #fb9db0"
  background: "#faf9fb / #121113"
  foreground: "#211f26 / #eeeef0"
  card: "var(--surface-1)"                # #ffffff / #1a191b
  secondary: "var(--surface-2)"           # #f2eff3 / #232225
  muted: "var(--surface-2)"
  muted-foreground: "#65636d / #b5b2bc"
  accent: "#ffe9f0 / #381525"
  accent-foreground: "#3a0f1e / #fb9db0"
  border: "#dbd8e0 / #3c393f"
  border-subtle: "#eae7ec / #2b292d"
  border-strong: "#8e8c99 / #6f6d78"
  ring: "#d4567a / #f98aa0"
  destructive: "#d13415 / #ff977d"
  success: "#18794e / #3dd68c"
  warning: "#ab6400 / #ffca16"
  info: "#0d74ce / #70b8ff"
typography:
  display:
    fontFamily: "Black Han Sans, Pretendard Variable, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Black Han Sans, Pretendard Variable, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Pretendard Variable, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Pretendard Variable, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Pretendard Variable, -apple-system, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.01em"
rounded:
  control-inner: "0.5rem"
  control: "0.75rem"
  menu: "0.875rem"
  row: "0.875rem"
  card: "1.25rem"
  dialog: "1.25rem"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  button-cta:
    backgroundColor: "{colors.primary-control}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
---

# Design System: SiruBOT Dashboard

## Overview

**Creative North Star: "Mauve Crimson"**

Radix Mauve 계열의 차분한 중립색 위에 시루 핑크 한 가지만 올립니다. 핑크는 주요 액션·선택·포커스에만 쓰고, 면과 텍스트는 중립색이 맡습니다. 원본 디자인 시트는 `.design/sirubot-home-export.html`입니다.

Operate 모드로서의 정확한 시각 스캔성을 우선시하며, 현란한 그라디언트나 불필요한 장식 테두리 대신 표면(Surface) 레이어링과 섬세한 경계 대비(3:1 non-text contrast)로 기능의 위계를 분명히 합니다.

**Key Characteristics:**
- **One Accent**: 중립 Mauve 표면과 텍스트, 포인트는 시루 핑크 하나 (텍스트 쌍은 WCAG AA 4.5:1 목표).
- **Borderless Depth**: 굵은 외곽선 대신 불투명 표면 단계(`--surface-1..3`)와 고해상도 그림자(`--elev-1..5`)로 깊이를 표현.
- **Tactile & Confident**: 인셋 컨트롤 경계(`--control-boundary`)와 빠른 피드백 트랜지션(`transition-control duration-fast`)을 통한 탄탄한 손맛.

---

## Colors

Mauve Crimson 팔레트: Mauve 중립색 + 시루 핑크. 값은 Light / Dark 순서입니다.

### Primary
- **Siru Pink** (`#ee6f8b` / `#f98aa0`): `--primary`, `--brand`, `--primary-control`. CTA·기본 버튼 채움, 켜진 스위치.
- **Pink Hover** (`#e45f7d` / `#fb9db0`): 핑크 채움의 hover.
- **On Pink** (`#3a0f1e` / `#2a0b16`): 핑크 채움 위 텍스트.
- **Accent** (`#ffe9f0` / `#381525`, 텍스트 `#3a0f1e` / `#fb9db0`): 옅은 핑크 hover·선택 표면, `text-primary-text`.
- **Focus Ring** (`#d4567a` / `#f98aa0`).

### Neutral
- **Page Background** (`#faf9fb` / `#121113`): 페이지 캔버스.
- **Surface 1** (`#ffffff` / `#1a191b`): 카드, 모달, 패널.
- **Surface 2** (`#f2eff3` / `#232225`): 보조 컨트롤, muted.
- **Surface 3** (`#eae7ec` / `#2b292d`): 플로팅 저장 바, 호버 승격 (`hover:bg-surface-3`).
- **Body Foreground** (`#211f26` / `#eeeef0`): 본문과 제목.
- **Muted Foreground** (`#65636d` / `#b5b2bc`): 보조 설명, 라벨.
- **Border** (`#dbd8e0` / `#3c393f`): 기본 경계와 `--input`.
- **Border Subtle** (`#eae7ec` / `#2b292d`): 섹션 구분선.
- **Border Strong** (`#8e8c99` / `#6f6d78`): 컨트롤 경계. surface-1과 background 위에서 3:1을 넘고, surface-3 위(라이트는 surface-2도)에서는 못 미칩니다.

### Status
- **Success** (`#18794e` / `#3dd68c`): 성공, 온라인.
- **Warning** (`#ab6400` / `#ffca16`): 경고, 미저장 변경.
- **Destructive** (`#d13415` / `#ff977d`): 오류, 삭제, 무효 입력.
- **Info** (`#0d74ce` / `#70b8ff`): 안내, 봇 링크.

라이트 상태색을 surface-2·3이나 틴트 위 본문 텍스트로 쓰면 4.5:1에 못 미칠 수 있습니다.

### Rank
금·은·동: `#946010` / `#e8b54a`, `#6b6b6b` / `#b4b2b3`, `#8f5a26` / `#d2925a`.

### Named Rules
**The Surface-Driven Contrast Rule.** 컴포넌트 내부에서 임의의 `dark:` 유틸리티를 남발하지 않고, CSS 테마 변수(`globals.css`)의 표면 토큰을 단일 소스로 사용하여 라이트/다크 양쪽에서 최소 4.5:1(본문) / 3:1(비텍스트) 대비를 상시 보장한다.

---

## Typography

**Title Font:** Black Han Sans (`font-title`, 400 단일 굵기, OFL 1.1) — 랜딩(`components/home`)의 `text-2xl` 이상 h1·h2에만. 그 밖의 제목은 Pretendard
**Body Font:** Pretendard Variable (`--font-pretendard`)
**Sub/JP Font:** Pretendard JP Variable (`--font-pretendard-jp`)
**Fallback & Emoji:** Twemoji Mozilla (`/fonts/TwemojiMozilla.ttf`) → Apple Color Emoji / Segoe UI Emoji → 시스템 폰트

**Character:** 깔끔하고 정제된 고딕으로 긴 디스코드 서버/채널 이름과 음악 트랙 메타데이터를 왜곡 없이 선명하게 표시합니다.

### Hierarchy
- **Display** (Bold 700, `2.25rem` / 36px, `line-height: 1.2`): 대시보드 메인 랜딩 헤드라인.
- **Headline** (Bold 700, `1.5rem` / 24px, `line-height: 1.3`): 서버 대시보드 페이지 타이틀 및 주요 모달 제목.
- **Title** (Semibold 600, `1.125rem` / 18px, `line-height: 1.4`): 카드 헤더(`CardTitle`), 섹션 그룹 라벨.
- **Body** (Regular 400 / Medium 500, `0.875rem` / 14px, `line-height: 1.5`): 기본 설명 문구, 테이블 행 텍스트, 폼 컨트롤 본문.
- **Label / Micro** (Medium 500, `0.6875rem` / 11px, `text-2xs`): 배지, 상태 점 설명, 모바일 탭바 라벨. 워터마크나 극소형 메타데이터는 8px(`text-3xs`) 사용.

---

## Layout

- **Container Model**: 상단 네비게이션이 `sticky`이므로 `Container`(`max-w-7xl`, `pt-6 sm:pt-8 pb-16`)를 통해 헤더와의 최소 여백을 항상 유지합니다.
- **Mobile Navigation**: 모바일(`< md`)에서는 화면 아래에 붙은 전폭 탭바(`MobileTabBar`, 불투명 표면 + 둥근 위쪽 모서리 + 위쪽 그림자, 5칸 균등)가 활성화되며, 루트 레이아웃에서 `--tabbar-h`(4rem)와 safe-area를 고려한 패딩을 부여해 컨텐츠 가림을 방지합니다. 현재 탭은 아이콘 뒤 알약 배경과 굵은 글자로 표시합니다.
- **Sidebar & Scroll**: 서버 설정 사이드바(`ServerFeatureSidebar`)는 `lg:sticky lg:top-20`과 `max-h-[calc(100svh-7rem)] overflow-y-auto`를 적용해 작은 노트북 해상도에서도 스크롤이 끊기지 않습니다.
- **SaveBar Island**: 변경 사항 발생 시 화면 최하단에 플로팅되는 `SaveBar`(`bg-surface-3 rounded-card shadow-2xl`)는 포털로 마운트되며, 바의 실측 높이만큼 폼 하단에 여백을 확보합니다.

---

## Elevation & Depth

토널 레이어링(Tonal Layering)과 부드러운 그림자(Soft Elevation)의 하이브리드 체계를 채택합니다.
표면을 가르는 인위적인 테두리 선 대신, 배경(`--background`) 위에 카드(`--surface-1`), 카드 내부 그룹(`--surface-2`), 플로팅 요소(`--surface-3`)를 얹어 자연스럽게 계층을 형성합니다.

### Shadow Vocabulary
- **Elev-1 (`shadow-sm`)**: 카드 기본 안착 그림자 (`0 1px 2px 0 rgb(0 0 0 / 0.08)` / 다크에서는 불투명도 0.35로 보정).
- **Elev-2 (`shadow-md`)**: 호버된 카드, 서브 드롭다운 메뉴 (`0 2px 6px -2px rgb(0 0 0 / 0.1)`).
- **Elev-3 (`shadow-lg`)**: 컨텍스트 메뉴, 팝오버, 자동완성 리스트 (`0 6px 20px -8px rgb(0 0 0 / 0.16)`).
- **Elev-5 (`shadow-2xl`)**: 모달 대화상자(`Dialog`), 플로팅 저장 바(`SaveBar`) (`0 28px 64px -24px rgb(0 0 0 / 0.35)`).

### Named Rules
**The Borderless Depth Rule.** 카드의 윤곽을 두꺼운 border로 감싸지 않는다. 입체감은 오직 Surface 톤 차이와 Elevation 그림자만으로 나타내며, 외곽선은 인터랙티브 입력 폼의 3:1 경계(`shadow-control-boundary`)에 한해 제한적으로 사용한다.

---

## Shapes

- **Role-Based Radius**: 임의의 `rounded-lg` 대신 목적별 토큰만 사용한다.
  - `--r-control-inner` (`0.5rem` / 8px): 컨트롤 내부 칩, 애드온, 셀렉트 배지.
  - `--r-control` (`0.75rem` / 12px): 버튼, 입력창(`Input`), 셀렉트 트리거.
  - `--r-menu` (`0.875rem` / 14px): 드롭다운, 팝오버 메뉴 아이템.
  - `--r-row` (`0.875rem` / 14px): 카드 안의 그룹 행, 리스트 행.
  - `--r-card` (`1.25rem` / 20px): 카드 패널, 리스트 컨테이너, 섹션 래퍼.
  - `--r-dialog` (`1.25rem` / 20px): 모달 창(`Dialog`), 시트(`Sheet`).
  - `--radius-guild` (`30%`): 디스코드 서버 아이콘(`GuildIcon`, 서버 전환기). 크기에 비례하는 둥근 사각형이라 원형 아바타와 구분돼요.
  - `rounded-full`: 아바타, 상태 표시 점(`StatusDot`), 단독 칩에만 한정.

---

## Components

### Buttons
- **Shape**: `rounded-control` (12px), `h-10 px-4.5 text-sm font-medium` (모바일은 `h-11`).
- **Default/Primary**: `bg-primary text-primary-foreground hover:bg-primary-control-hover` — 핑크 채움.
- **CTA**: `bg-primary-control text-primary-control-text font-semibold shadow-sm hover:bg-primary-control-hover` — 주요 저장/진행 액션.
- **Secondary**: `bg-secondary text-secondary-foreground shadow-control-boundary hover:bg-surface-3` — 카드 위 보조 버튼.
- **Destructive**: `bg-destructive/10 text-destructive hover:bg-destructive/15` — 위험 작업.

### Inputs & Fields
- **Style**: `h-10 rounded-control bg-input px-3.5 py-1 text-sm text-foreground shadow-control-boundary`.
- **Focus**: `focus-visible:ring-2 focus-visible:ring-ring`.
- **Invalid**: `aria-invalid:shadow-control-boundary-invalid aria-invalid:focus-visible:ring-destructive`.

### Cards & Panels
- **Structure**: `rounded-card bg-card text-card-foreground shadow-sm p-5 flex flex-col gap-4`.
- **Muted Variant**: 카드 내부의 2차 구역은 `bg-muted` (`--surface-2`)로 중첩.

### Floating SaveBar
- **Placement**: Portal 기반 화면 하단 중앙 플로팅.
- **Treatment**: `bg-surface-3 rounded-card shadow-2xl px-5 py-3 border-0 flex items-center justify-between`.

### Notice & Callout Boxes (InfoBox / WarningBox)
- **Structure**: `rounded-menu px-4 py-3 text-sm break-words space-y-1`.
- **InfoBox**: `bg-muted/20 text-muted-foreground` — 부드러운 상태 안내.
- **WarningBox**: `border border-warning/30 bg-warning/5 text-warning` — 경고 상태 알림 (`role="alert"`).

---

## Do's and Don'ts

### Do:
- **Do** 컨트롤 요소에 `shadow-control-boundary`를 사용하여 배경과 3:1 이상의 비텍스트 대비를 충족하세요.
- **Do** 색상 또는 표면 토큰을 수정한 후에는 반드시 `python3 scripts/wcag-contrast-audit.py`를 실행하여 `Unexpected failures: 0`을 확인하세요.
- **Do** 전환 효과에 `transition-control duration-fast` (`150ms ~ 200ms`)를 일관되게 사용하세요.
- **Do** 트랙 타이틀은 유효한 URL이 있을 때 새 탭 링크(`<a>`)로 렌더링하세요.
- **Do** 외부 썸네일 이미지(`i.ytimg.com` 등)는 프록시 병목 방지를 위해 `unoptimized` 속성이나 `MockThumbnail` 폴백을 갖춘 `<img>`를 사용하세요.

### Don't:
- **Don't** 카드 좌측에 `border-l-4` 같은 두꺼운 단측 강조선을 두지 마세요 (AI 슬롭 패턴 금지).
- **Don't** 컴포넌트 코드 내부에서 임의의 HEX 색상(`#f98aa0`)이나 Tailwind 기본 팔레트(`text-pink-400`)를 인라인으로 하드코딩하지 마세요.
- **Don't** 중립 배경 위에서 `text-primary`를 텍스트 색상으로 직접 쓰지 마세요 (대비 부족, 대신 `text-primary-text` 사용).
- **Don't** 새 코드에 임의의 `rounded-lg/xl`을 사용하지 말고 `--r-*` 토큰을 사용하세요.
