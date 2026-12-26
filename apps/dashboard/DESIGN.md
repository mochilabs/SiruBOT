---
name: SiruBOT Dashboard
description: 디스코드 음악과 서버 관리를 위한 웹 대시보드. Mauve 중립색 위에 시루 핑크 한 가지를 쓰는 아이덴티티.
colors:
  # 라이트 테마 값, 그 아래 *-dark가 기본 테마인 다크 값이에요. 나머지 토큰(그림자, 모션, z-index, 판 크기)은 tokens.json에 있어요.
  primary: "#ee6f8b"
  primary-foreground: "#3a0f1e"
  primary-control-hover: "#e45f7d"
  primary-text: "#3a0f1e"
  ring: "#d4567a"
  accent: "#ffe9f0"
  accent-foreground: "#3a0f1e"
  background: "#faf9fb"
  foreground: "#211f26"
  surface-1: "#ffffff"
  surface-2: "#f2eff3"
  surface-3: "#eae7ec"
  muted-foreground: "#65636d"
  border: "#dbd8e0"
  border-subtle: "#eae7ec"
  border-strong: "#8e8c99"
  switch-thumb: "#ffffff"
  destructive: "#b82e12"
  success: "#167049"
  warning: "#8f5400"
  info: "#0b64b1"
  primary-dark: "#f98aa0"
  primary-foreground-dark: "#2a0b16"
  primary-control-hover-dark: "#fb9db0"
  accent-dark: "#381525"
  background-dark: "#121113"
  foreground-dark: "#eeeef0"
  surface-1-dark: "#1a191b"
  surface-2-dark: "#232225"
  surface-3-dark: "#2b292d"
  muted-foreground-dark: "#b5b2bc"
  border-dark: "#3c393f"
  border-strong-dark: "#6f6d78"
  destructive-dark: "#ff977d"
  success-dark: "#3dd68c"
  warning-dark: "#ffca16"
  info-dark: "#70b8ff"
  # Discord 모양 미리보기 전용. 앱 UI에는 쓰지 않아요.
  discord-primary: "#5865f2"
  discord-embed: "#f7f5f6"
  discord-btn-active: "#e6e2e5"
  discord-embed-dark: "#2b2d31"
  discord-btn-active-dark: "#4e5058"
  discord-btn-hover-dark: "#6d6f78"
  discord-bg-dark: "#35373c"
typography:
  display:
    fontFamily: "Black Han Sans, Pretendard, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 400
    lineHeight: 1.18
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Black Han Sans, Pretendard, sans-serif"
    fontSize: "3rem"
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  page-title:
    fontFamily: "Pretendard, -apple-system, sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Pretendard, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Pretendard, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "-0.01em"
  caption:
    fontFamily: "Pretendard, -apple-system, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.54
    letterSpacing: "-0.01em"
  label:
    fontFamily: "Pretendard, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "-0.01em"
rounded:
  control-inner: "0.5rem"
  control: "0.75rem"
  menu: "0.875rem"
  row: "0.875rem"
  card: "1.25rem"
  dialog: "1.25rem"
  guild: "30%"
  full: "9999px"
spacing:
  # Tailwind 4px 격자. 실제로 쓰는 단계만 적어요.
  "0.5": "2px"
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "2.5": "10px"
  "3": "12px"
  "3.5": "14px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "7": "28px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  "16": "64px"
  "24": "96px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.primary-control-hover}"
  button-cta:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-3}"
  button-ghost:
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "40px"
  input:
    backgroundColor: "{colors.border}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    padding: "4px 14px"
    height: "40px"
  card:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.card}"
    padding: "24px"
  list-row:
    rounded: "{rounded.row}"
    padding: "10px 12px"
  selected-option:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-foreground}"
    rounded: "{rounded.control}"
  badge:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    padding: "4px 10px"
  slider-track:
    backgroundColor: "{colors.surface-2}"
    rounded: "{rounded.full}"
    height: "20px"
  slider-fill:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.full}"
  switch-track-on:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.full}"
    width: "44px"
    height: "24px"
---

# Design System: SiruBOT Dashboard

값의 단일 소스는 `src/app/globals.css`(토큰)와 `src/components/{ui,primitives}`(컴포넌트)예요. 이 문서는 그 요약이라, 값이 어긋나면 코드가 맞아요. 위 frontmatter는 라이트 테마 값만 담고, 다크 값과 그림자·모션·z-index·판 크기까지 담은 기계용 사본은 `tokens.json`(W3C DTCG 2025.10 형식, 다크는 `$extensions["org.sirubot.mode"].dark`)이에요. tokens.json은 손으로 고치지 않고 globals.css를 바꾼 뒤 `yarn workspace @sirubot/dashboard tokens`(`scripts/design-tokens.mjs`)로 다시 만들어요. 어긋나면 `src/design-tokens.guard.test.ts`가 실패해요. 이 문서의 frontmatter와 본문은 직접 고쳐요.

## Overview

**Creative North Star: "Mauve Crimson"**

Radix Mauve 계열의 차분한 중립색 위에 시루 핑크 한 가지만 올립니다. 핑크는 주요 액션·선택·포커스에만 쓰고, 면과 텍스트는 중립색이 맡습니다.

Operate 모드로서의 정확한 시각 스캔성을 우선시하며, 현란한 그라디언트나 불필요한 장식 테두리 대신 표면(Surface) 레이어링과 섬세한 경계 대비(3:1 non-text contrast)로 기능의 위계를 분명히 합니다.

**Key Characteristics:**
- **One Accent**: 중립 Mauve 표면과 텍스트, 포인트는 시루 핑크 하나 (텍스트 쌍은 WCAG AA 4.5:1 목표).
- **Borderless Depth**: 카드는 굵은 외곽선 대신 불투명 표면 단계(`--surface-1..3`)와 그림자(`--elev-*`)로 깊이를 표현.
- **Tactile & Confident**: 인셋 컨트롤 경계(`--control-boundary`)와 빠른 피드백 트랜지션(`transition-control duration-fast`)을 통한 탄탄한 손맛.

---

## Colors

Mauve Crimson 팔레트: Mauve 중립색 + 시루 핑크. 값은 Light / Dark 순서입니다.

### Primary
- **Siru Pink** (`#ee6f8b` / `#f98aa0`): `--primary`, `--brand`, `--primary-control`. CTA·기본 버튼 채움, 켜진 스위치.
- **Pink Hover** (`#e45f7d` / `#fb9db0`): `--primary-control-hover`. 핑크 채움의 hover.
- **On Pink** (`#3a0f1e` / `#2a0b16`): `--primary-foreground`, `--primary-control-text`. 핑크 채움 위 텍스트.
- **Accent** (`#ffe9f0` / `#381525`): `--accent`. 선택 표면 하나: 활성 내비 표시기(navbar, 독, 사이드바, `/design` 목차), 선택된 옵션·칩·이모지. 글자는 `text-accent-foreground`. 반투명 `bg-primary-control/10~15`로 선택을 표시하지 않아요(바탕색과 섞여 화면마다 핑크가 달라져요). `bg-primary-control/5` 같은 옅은 틴트는 hover에만 써요.
- **Primary Text** (`#3a0f1e` / `#f98aa0`): `--accent-foreground` = `--primary-text`. 중립 배경 위에서 핑크 계열 텍스트가 필요할 때 `text-primary-text`. 다크에서는 `--brand`와 같아 글자·아이콘·스위치 핑크가 한 색이에요.
- **Focus Ring** (`#d4567a` / `#f98aa0`): `--ring`.
- **Switch Thumb** (`#ffffff`): `--switch-thumb`. 양쪽 모드 동일.

### Neutral
- **Page Background** (`#faf9fb` / `#121113`): 페이지 캔버스.
- **Surface 1** (`#ffffff` / `#1a191b`): 카드, 모달, 패널, 모바일 탭바, 푸터.
- **Surface 2** (`#f2eff3` / `#232225`): 보조 컨트롤, muted, 리스트 행 hover, 카드 안 인셋 타일.
- **Surface 3** (`#eae7ec` / `#2b292d`): 플로팅 저장 바, 버튼 hover 승격 (`hover:bg-surface-3`).
- **Body Foreground** (`#211f26` / `#eeeef0`): 본문과 제목.
- **Muted Foreground** (`#65636d` / `#b5b2bc`): 보조 설명, 라벨. `--dot-neutral`도 이 값을 따라요.
- **Border** (`#dbd8e0` / `#3c393f`): 기본 경계와 `--input`.
- **Border Subtle** (`#eae7ec` / `#2b292d`): 섹션 구분선, 팝업·탭바 경계.
- **Border Strong** (`#8e8c99` / `#6f6d78`): 컨트롤 경계(`--control-boundary`). surface-1과 background 위에서 3:1을 넘고, surface-3 위(라이트는 surface-2도)에서는 못 미칩니다.

### M3 표면 역할 대응
| 우리 토큰 | M3 역할 | 쓰임 |
|---|---|---|
| `background` | surface | 페이지 캔버스 |
| `--surface-1` / `card` | surface-container-low | 카드, 패널 |
| `--surface-2` | surface-container | 안쪽 상자, 미리보기, 보조 컨트롤 |
| `--surface-3` | surface-container-high | hover 승격, 떠 있는 바 |
| `popover` | surface-container | 메뉴, 팝오버 |
| `--accent` | secondary-container | 선택 표시 |
| `--primary-control` | primary | 주요 컨트롤 |

### Status
- **Success** (`#167049` / `#3dd68c`): 성공, 온라인.
- **Warning** (`#8f5400` / `#ffca16`): 경고, 미저장 변경. 채움 위 글자는 `--warning-foreground` (`#ffffff` / `#2e1d00`).
- **Destructive** (`#b82e12` / `#ff977d`): 오류, 삭제, 무효 입력. 채움 위 글자는 `--destructive-foreground` (`#ffffff` / `#1f0c07`).
- **Info** (`#0b64b1` / `#70b8ff`): 안내, 봇 링크.

라이트 상태색을 surface-2·3이나 틴트 위 본문 텍스트로 쓰면 4.5:1에 못 미칠 수 있습니다.

### Rank
금·은·동 `--rank-1/2/3`: `#946010` / `#e8b54a`, `#6b6b6b` / `#b4b2b3`, `#8f5a26` / `#d2925a`.

### Discord 미리보기
디스코드 화면을 흉내 내는 미리보기(임베드, 메시지 빌더, 랜딩 목업)에만 쓰는 토큰이에요. 앱 UI에는 쓰지 않아요.
- `--discord-bg` (`#ffffff` / `#35373c`), `--discord-embed` (`#f7f5f6` / `#2b2d31`)
- `--discord-text` (`#313338` / `#dbdee1`), `--discord-text-muted` (`#57555c` / `#adb3bc`)
- `--discord-btn-active` (`#e6e2e5` / `#4e5058`), `--discord-btn-hover` (`#d8d3d7` / `#6d6f78`)
- `--discord-light` (`#3f4ac2` / `#a7aef9`), 브랜드색 `--discord-primary` `#5865f2`, 음성 `--discord-voice` `#23a559`

### Form 보조 토큰
`--outline-fill`/`--outline-fill-hover`(outline 버튼·배지 바닥), `--input-group-fill`(+`-disabled`, `-invalid-ring`), `--destructive-focus-fill`. 모두 `--input`·`--destructive`에서 `color-mix`로 만들어서 다크에서 알아서 진해져요.

### Named Rules
**The Surface-Driven Contrast Rule.** 컴포넌트 내부에서 임의의 `dark:` 유틸리티를 남발하지 않고, CSS 테마 변수(`globals.css`)의 표면 토큰을 단일 소스로 사용하여 라이트/다크 양쪽에서 최소 4.5:1(본문) / 3:1(비텍스트) 대비를 상시 보장한다.

---

## Typography

**Title Font:** Black Han Sans (`font-title`, 400 단일 굵기, OFL 1.1) — 랜딩(`components/home`)의 `text-2xl` 이상 h1·h2에만. 그 밖의 제목은 Pretendard
**Body Font:** Pretendard Variable (`--font-pretendard`)
**Sub/JP Font:** Pretendard JP Variable (`--font-pretendard-jp`)
**Fallback & Emoji:** Twemoji Mozilla (`/fonts/TwemojiMozilla.ttf`, 필요한 글자만 lazy) → Apple Color Emoji / Segoe UI Emoji → 시스템 폰트

**Character:** 깔끔하고 정제된 고딕으로 긴 디스코드 서버/채널 이름과 음악 트랙 메타데이터를 왜곡 없이 선명하게 표시합니다.

### Hierarchy
Tailwind 기본 스케일보다 한 단계씩 키워서 한글 가독성을 맞췄어요(`globals.css`의 `@theme`). 본문 기본 자간은 `-0.01em`.

- **Display** (`font-title`, `clamp(2.5rem,12vw,3rem)` → `sm:text-5xl` → `lg:text-[3.5rem]`, leading 1.18, 자간 `-0.04em`): 랜딩 히어로 h1 하나. 모바일은 화면 폭을 따라 40~48px(375px에서 45px)이라 가장 긴 줄도 한 줄에 들어가요.
- **Headline** (`font-title` `text-3xl`~`text-5xl`/`lg:text-6xl`, leading 1.12~1.2, 자간 `-0.02em`): 랜딩 섹션 h2. 앱 화면의 섹션은 `PageSection` h2 `text-lg font-semibold`.
- **Page Title** (Bold, `PageHeader` h1 `text-3xl sm:text-4xl lg:text-5xl`, `tracking-[-0.02em]`): 앱 페이지 제목. 설명은 `text-sm sm:text-base font-medium text-muted-foreground`.
- **Title** (Bold, `text-lg leading-tight tracking-tight`): `CardTitle`, 다이얼로그 제목.
- **Body** (`text-sm` = `0.9375rem`/15px, line-height `1.5rem`): 설명, 폼 컨트롤, 테이블 행.
- **Caption** (`text-xs` = `0.8125rem`/13px, line-height `1.25rem`): 라벨, 배지, 푸터, 메타.
- **Label** (`text-2xs` = `0.75rem`/12px, line-height `1rem`): 셀렉트 그룹 라벨 같은 12px 글자. 독 탭 라벨은 `text-xs`예요.
- **Watermark** (`text-3xs` = `0.5rem`/8px): `MockThumbnail`의 "이미지 없음" 같은 극소형 문구에만.

숫자가 바뀌는 곳(통계, 페이지 수)은 `tabular-nums`.

---

## Layout

- **Container Model**: 상단 네비게이션이 `sticky`이므로 `Container`(`max-w-7xl px-(--page-margin)`, `pt-0 sm:pt-8 pb-16`, `min-h-[calc(100svh-var(--navbar-h))]`, `wide`면 `xlarge:max-w-(--page-max-xl)`)를 통해 헤더와의 최소 여백을 유지합니다. 모바일은 위 여백 없이 페이지 머리가 바로 붙어요.
- **Navbar**: `--navbar-h` 4rem(1024px~ 5rem), 로고 글자 24px(1024px~ 30px), 메뉴 글자 14px(1024px~ 16px). 푸터 로고는 navbar 로고보다 작게 둬요. `data-site-chrome="top"`. 맨 위에서는 투명, 스크롤하면 `glass-chrome`(바탕 `--background`), 아래 선 없음. 활성 링크는 스프링으로 따라다니는 `bg-accent rounded-menu` 표시기와 `text-accent-foreground`. `< md`에서 로그인 상태면 로고 + 검색 아이콘만 두고, 아바타 메뉴·테마는 `/profile`(독의 아바타 탭)로 가요.
- **Mobile Dock**: `< md`에서 화면 가장자리에서 `--dock-inset`(16px) 띄운 플로팅 독(`MobileTabBar`: `rounded-card glass-chrome shadow-lg`, 위 선 없음, 탭 줄 `--tabbar-h` 4rem). 탭은 서버 · 플레이리스트 · 차트 · 상태 · 아바타, 독은 `max-w-(--dock-max-w)`(28rem)로 가운데에 모이고 5칸은 같은 폭(`grid-cols-5`), 라벨 `text-xs`에 좁은 칸용 `shortLabel`(플레이리스트 → 재생목록). 재생 중 바·미니 플레이어도 `md` 미만에서 같은 최대 폭이에요. 현재 탭은 아이콘 뒤 `bg-accent` 알약(`layoutId` 이동)과 `text-accent-foreground`. 아바타 탭은 24px 원형(활성 `ring-2 ring-accent-foreground`), 로딩은 원형 Skeleton, 사진이 없으면 이름 첫 글자, 로그아웃 상태는 사람 아이콘 + "로그인". 독 밑에는 `pointer-events-none` 얇은 스크림(`from-background/90`, `z-(--z-scrim)`)이 깔려요. 독은 자기 실제 높이(저장 행 포함)를 `--dock-h`로 알리고, `--bottom-chrome`(독이 차지하는 전체 높이, `md` 이상 0)과 `--float-bottom`(독 위 8px, `md` 이상 하단 0.75rem)이 그걸 따라요.
- **Panes**: `/servers/[id]`·`/admin`·`/playlists`는 `ListDetailLayout`(840px부터 목록 판 `--pane-list` + 상세, sticky와 스크롤은 판이 맡아요). 840px 미만은 서버 설정·관리자가 "☰ + 제목" 왼쪽 시트, `/playlists`는 목록 → 상세(뒤로 버튼, `?id=`로 선택 유지). `/player/[id]`는 `SupportingPaneLayout`(검색·재생 기록이 `--pane-support` 보조 판). 1600px(`xlarge`) 이상에서 서버 설정 페이지는 `Container wide`(`--page-max-xl`)로 넓어지고, 미리보기가 있는 화면에서만 오른쪽에 `--pane-support` 세 번째 판("미리보기")이 `#feature-preview-slot`으로 열려요. 미리보기는 `FeaturePreview`로 감싸면 xlarge에서만 그 판으로 포털되고, 그 아래에서는 제자리에 그대로 그려져요(표현 전용 조각에만, 모달 안에서는 쓰지 않아요). 꺼진 기능 안내는 `FeatureOffNotice` 하나. `html`에는 `scroll-padding-block-start: var(--navbar-h)`와 `scroll-padding-block-end: var(--bottom-chrome)`가 있어요. 푸터도 `pb-(--bottom-chrome)`.
- **SaveBar**: 변경 사항이 생기면 나타나요. `< md`에서는 독 안 저장 행(`#dock-save-slot`으로 포털, 탭 줄 위, 문구 `text-sm`, 버튼 `h-11`)이라 독이 위로 늘어나요. `md` 이상은 카드 너비 섬(`bg-surface-3 rounded-card shadow-lg`, `bottom-(--float-bottom)`, `z-(--z-savebar)`, 버튼 `h-9 pointer-coarse:h-11`)이에요. 즉시 스위치 쓰기가 진행 중이면 저장 버튼이 잠기며, 필수 값이 비어 있으면 `blockedReason`으로 사유를 안내하고 저장을 막아요.
- **Floating bars**: 재생 중 바(`/player/[id]`)와 미니 플레이어(그 밖)는 독에 합치지 않고 `bottom-(--float-bottom)`에 독과 같은 너비(`inset-x-(--dock-inset)`)·`rounded-card`·`glass-chrome`로 떠요. 미니 플레이어는 `/player/{id}`로 가요.
- **Z-index 스케일**: `--z-content` 10 < `--z-scrim` 20 < `--z-savebar` 30 < `--z-float` 40 (독, 미니 플레이어, 재생 중 바, 모바일 고정 제목 바) < `--z-overlay` 50 (네비바, 다이얼로그, 시트) < `--z-popover-high` 60 < `--toast-z` 100. 숫자를 직접 쓰지 말고 `z-(--z-*)`.
- **Window classes & breakpoints**: M3 창 크기는 compact <600 · medium 600–839 · expanded 840–1199 · large 1200–1599 · xlarge 1600+. Tailwind 변형은 `expanded:`(52.5rem)·`large:`(75rem)·`xlarge:`(100rem)이고, JS는 `lib/breakpoints`(`minWidth`/`maxWidth`)와 `useWindowClass`/`useMinWidth`/`useMaxWidth`(`hooks/use-window-class`)만 써요. `useMediaQuery`에 px 문자열을 직접 넘기지 않아요(`breakpoints.guard.test.ts`).
- **Page margin & panes**: `--page-margin`(16 / 640px~24 / 1024px~32px)을 `Container`·navbar·footer가 함께 따라요. 판 토큰은 `--pane-gap` 1.5rem, `--pane-list` 16rem(1200px~ 18rem), `--pane-support` 360px(1200px~ 412px), `--pane-sticky-top`(`--navbar-h` + 1rem). 페이지는 손으로 짠 사이드바 그리드 대신 `layout/list-detail-layout`(목록 + 상세, `compactView`로 좁은 화면 표시 선택)과 `layout/supporting-pane-layout`(본문 + 고정 폭 보조 판, `stickySupport`)을 써요. 기존 페이지 이전은 3단계예요.
- **Page Skeleton**: `PageHeader`(제목·설명·액션 슬롯)와 `PageSection`(제목, 개수, 액션)이 화면의 기본 뼈대예요.

---

## Elevation & Depth

토널 레이어링(Tonal Layering)과 부드러운 그림자(Soft Elevation)의 하이브리드 체계를 채택합니다.
배경(`--background`) 위에 카드(`--surface-1`), 카드 내부 그룹(`--surface-2`), 플로팅 요소(`--surface-3`)를 얹어 자연스럽게 계층을 형성합니다.

### Shadow Vocabulary
컴포넌트에서는 `--elev-*`를 직접 쓰지 않고 Tailwind 이름(`shadow-*`)으로 써요. 다크 모드는 불투명도를 높여 보정돼요. (`--elev-4`는 없어요.)
- **`shadow-sm` = elev-1** (`0 1px 2px 0 rgb(0 0 0 / 0.08)`): 카드 기본, `cta` 버튼, 세그먼트 컨트롤의 선택 표시기.
- **`shadow-md` = elev-2** (`0 2px 6px -2px …`): `raised` 카드, `cta` 버튼 hover로 떠오를 때.
- **`shadow-lg` = elev-3** (`0 6px 20px -8px …`): 토스트, 모바일 독, 미니 플레이어, 재생 중 바, `SaveBar`, 알약 스위치.
- **`shadow-2xl` = elev-5** (`0 28px 64px -24px …`): 다이얼로그, 시트, 드롭다운·셀렉트·팝오버.
- **`shadow-control-boundary`**: `inset 0 0 0 1px var(--border-strong)` 인셋 외곽선. 입력·셀렉트·보조 버튼. 잘못된 입력은 `shadow-control-boundary-invalid`.

### Named Rules
**The Borderless Depth Rule.** 카드의 윤곽을 `border`로 두르지 않는다. 입체감은 Surface 톤 차이와 그림자로 만든다. 테두리는 아래에만 허용돼요: 입력 컨트롤의 3:1 경계(`shadow-control-boundary`), 떠 있는 팝업·푸터의 `border-border-subtle`, `outline` 버튼·배지, `WarningBox`.

**The Restrained Glass Rule.** 유리(반투명 + blur)는 화면 가장자리 UI에만 써요: 스크롤된 navbar, 모바일 독, 재생 중 바, 미니 플레이어. 유틸은 `glass-chrome` 하나(`color-mix(--glass-base 78%)` + `blur(16px) saturate(1.5)`, 기본 바탕 `--surface-2`, navbar는 `[--glass-base:var(--background)]`)이고, blur 미지원·`prefers-reduced-transparency`에서는 불투명해져요. 카드·메뉴·팝오버·폼·다이얼로그 콘텐츠에는 쓰지 않아요.

---

## Shapes

- **Role-Based Radius**: 임의의 `rounded-lg`/`xl`/`md` 대신 목적별 토큰만 쓴다.
  - `rounded-control-inner` (`0.5rem`): 컨트롤 내부 칩, 애드온, `xs` 버튼, 스켈레톤.
  - `rounded-control` (`0.75rem`): 버튼, 입력창, 셀렉트 트리거, 팝업 안의 항목.
  - `rounded-menu` (`0.875rem`): 드롭다운·셀렉트·팝오버 컨테이너, 네비 활성 표시기, 경고 박스.
  - `rounded-row` (`0.875rem`): 카드 안의 그룹 행, 리스트 행.
  - `rounded-card` (`1.25rem`): 카드, 토스트, 모바일 탭바 위쪽(`rounded-t-card`), 섹션 래퍼.
  - `rounded-dialog` (`1.25rem`): 다이얼로그, 시트(`rounded-t-dialog`/`rounded-b-dialog`).
  - `rounded-guild` (`--radius-guild`, `30%`): 디스코드 서버 아이콘. 크기에 비례해서 원형 아바타와 구분돼요.
  - `rounded-full`: 아바타, 상태 점, 배지, 스위치, 알약, 슬라이더 트랙·채움.
- 컴포넌트 코드에서는 `--r-*` 변수 대신 `rounded-*` 클래스를 쓴다(`--r-*`는 클래스가 못 닿는 `clip-path`·인라인 스타일용).

---

## Motion

Material Design 3 Expressive 모션 물리 시스템(Spatial vs Effects)을 CSS와 Framer Motion 양쪽에 통일해 적용해요.

- **Spatial (공간 모션 — 이동·크기·변형, 살짝 오버슈트)**:
  - CSS: `--motion-spatial-fast` 350ms (`--ease-spatial-fast` `cubic-bezier(0.42, 1.67, 0.21, 0.9)`), `--motion-spatial-default` 500ms (`--ease-spatial-default` `cubic-bezier(0.38, 1.21, 0.22, 1)`), `--motion-spatial-slow` 650ms (`--ease-spatial-slow` `cubic-bezier(0.39, 1.29, 0.35, 0.98)`).
  - JS (`src/components/motion/tokens.ts`, 초 단위 길이는 `src/components/motion/durations.ts`의 `motionFast`·`motionSpatialFast` 등): `M3_SPRING.expressive.{fastSpatial, defaultSpatial, slowSpatial}` (및 차분한 `M3_SPRING.standard.*`). `SPRING_SNAPPY` = `expressive.fastSpatial`, `SPRING_SNAPPY_SOFT` = `expressive.defaultSpatial`.
- **Effects (효과 모션 — 색상·투명도·그림자, 오버슈트 없음)**:
  - CSS: `--motion-effects-fast` 150ms (`--ease-effects-fast` `cubic-bezier(0.31, 0.94, 0.34, 1)`), `--motion-effects-default` 200ms (`--ease-effects-default` `cubic-bezier(0.34, 0.8, 0.34, 1)`), `--motion-effects-slow` 300ms (`--ease-effects-slow` `cubic-bezier(0.34, 0.88, 0.34, 1)`).
  - 기존 `duration-fast/base/slow` (`--motion-fast/base/slow`)와 `ease-standard`는 Effects 토큰을 가리켜요.
  - JS: `M3_SPRING.expressive.{fastEffects, defaultEffects, slowEffects}` (임계 감쇠 $\zeta=1.0$).
- **`transition-control`**: 색상·배경·그림자는 `effects-fast`(오버슈트 없음), `transform`/`translate`/`scale`은 `spatial-fast`(스프링 탄성)로 속성별로 분리해 전환해요.
- **유틸리티**: `pop-in`(팝업 진입: transform은 `spatial-fast`, opacity는 `effects-fast`), `animate-savebar-in`(SaveBar 진입), `[data-stagger] > *`(자식 순차 진입, 24ms 간격), `animate-page-in`(페이지 페이드), `animate-pulse-soft`, `animate-heartbeat`, `animate-toast-progress`, `scrollbar-none`.
- **Reduced motion**: 전역으로 모든 전환·애니메이션을 0.01ms로 줄이고, `pop-in`·`stagger`·마키는 개별적으로 끕니다. Framer Motion 컴포넌트는 `useReducedMotion()`으로 즉시 전환(`duration: 0`)해요.
- 라우트/테마 전환은 View Transitions(`--motion-effects-slow` 300ms 페이드).

---

## Components

### Buttons
- **Base**: `rounded-control text-sm font-medium transition-control duration-fast`, 누르면 `active:scale-[0.97]`, 포커스 `ring-2 ring-ring`. 스타일은 서버에서도 쓰는 `src/components/ui/button-variants.ts`에 있어요.
- **Variants**: `default`·`primary`(`bg-primary text-primary-foreground hover:bg-primary-control-hover`), `cta`(`bg-primary-control text-primary-control-text font-semibold shadow-sm`, 저장/진행, 포커스 링에 `ring-offset-2`), `secondary`·`icon`(`bg-secondary shadow-control-boundary hover:bg-surface-3`), `ghost`(`text-foreground/75 hover:bg-foreground/5 hover:text-foreground`), `danger`/`destructive`(`bg-destructive/10 text-destructive hover:bg-destructive/15`), `outline`(`border border-border-strong bg-outline-fill hover:bg-outline-fill-hover`), `link`(`text-primary-text underline-offset-4`, 눌러도 줄지 않음), `state-toggle`(`bg-primary/10 text-primary-text`, `data-active=true`면 `bg-primary-control text-primary-control-text`).
- **CTA hover**: `CTA_HOVER`가 마우스 기기(`pointer-fine`)에서만 `-translate-y-0.5 shadow-md`로 살짝 띄우고, 안의 아이콘은 `group/cta`로 함께 움직여요. reduced motion에서는 뜨지 않아요.
- **Sizes**: `xs` h-7 px-2.5 `text-xs` (`rounded-control-inner`), `sm` h-9 px-3.5, `md`·기본 h-10 px-4.5, `lg` h-11 px-5.5, `xl` h-12 px-6 `text-base font-bold`. 아이콘 전용 `icon-xs` 28 / `icon-sm` 32 / `icon` 40 / `icon-lg` 44px. 기본·`md`·`icon`은 모바일(`max-sm`)에서 44px.
- `loading`, `status`(제출 결과 아이콘)를 지원해요.

### Inputs & Fields
- **Input**: `h-10 rounded-control bg-input px-3.5 py-1 text-sm shadow-control-boundary` (모바일 h-11). `Textarea`는 `min-h-20 px-3.5 py-2.5 resize-y leading-relaxed`.
- **Focus**: `focus-visible:ring-2 focus-visible:ring-ring`. **Invalid**: `aria-invalid:shadow-control-boundary-invalid aria-invalid:focus-visible:ring-destructive`.
- **Field**: 라벨(`text-sm font-semibold`, 필수 `*` + sr-only "(필수)") · 설명 · 오류(`text-sm font-medium text-destructive`, `role="alert"`)를 `aria-describedby`로 묶는 래퍼. 폼은 `Field`로 감싸세요.
- **Switch**: 트랙 `bg-secondary shadow-control-boundary`, 켜지면 `bg-primary-control`에 경계를 지워요. 손잡이는 `bg-switch-thumb`(흰색)이고 `spatial-fast` 스프링으로 미끄러지며, 누르는 동안 트랙은 `scale-[0.96]`, 손잡이는 가로로 `scale-x-110` 늘어나요. `sm` 36×20, `md` 44×24.
- **Slider**: 채움형 알약(`ui/slider`, Base UI 위의 `Slider`·`RangeSlider`). 트랙 `rounded-full bg-secondary shadow-control-boundary hover:bg-surface-3`, 채움 `bg-primary-control`(끄는 중 `-hover`), 손잡이는 채움 안의 세로 막대(`bg-primary-control-text`). 굵기는 `sm` 14px · `md` 20px · 아이콘형 `inline` 32px(볼륨처럼 알약 안에 아이콘과 값)이고, 터치 기기에서는 투명 영역으로 누를 높이를 44px로 맞춰요. 12칸 이하면 눈금, 0을 가로지르면 0부터 채우고, `reference`로 100% 기준선을 그어요. 값을 누르면 보이는 단위 그대로 직접 입력해요. 끝을 넘어 끌면 고무줄처럼 늘어나고, 키를 뗄 때 한 번 저장해요. 설정 화면은 라벨 줄 오른쪽에 값을 둬요.
- **Select / Dropdown**: 트리거는 입력과 같은 바탕·경계(`bg-input shadow-control-boundary hover:bg-surface-3`)에 높이 `h-9`(`sm` h-7), 팝업은 `pop-in rounded-menu border border-border-subtle bg-popover shadow-2xl`. 항목 hover·키보드 강조는 `bg-surface-2`, 선택된 항목은 다른 선택 표시와 같은 `bg-accent text-accent-foreground font-semibold`. 메뉴의 위험 항목은 `text-destructive`에 `bg-destructive-focus-fill` 강조.
- **Tabs**: 기본은 `line` 변형이라 바탕 없이 활성 탭 글자가 `text-foreground`가 되고 아래 2px `bg-primary-control` 밑줄이 나타나요. `default` 변형은 `bg-muted rounded-control` 안에서 활성 탭이 `bg-background shadow-sm`로 떠요.
- **ResponsiveModal**: 640px 이상은 `Dialog`, 미만은 아래에서 올라오는 `Sheet`(`max-h-[85dvh] rounded-t-dialog`).

### Cards & Panels
- **Base**: `rounded-card bg-card shadow-sm flex flex-col gap-4 overflow-hidden`.
- **Variants**: `muted`(`bg-muted`), `raised`(`shadow-md`), `interactive`(`hover:bg-muted active:scale-[0.99]`, 클릭 가능한 카드).
- **Padding**: `sm` p-4 · `md`(기본) p-4 sm:p-6 · `lg` p-4 sm:p-7. 모바일은 모두 16px이고, 페이지에서 카드 패딩을 화면 폭별로 바꾸지 않아요(`layout-inset.guard.test.ts`).
- **StatCard**: `Card` + 라벨(`text-xs`) · 값(`text-2xl font-bold tabular-nums`, 카운트업은 기본 꺼짐이며 `countUp`으로 프로필 출석에만 켬) · 증감(`text-success`/`text-destructive`). 카드 안에 인셋으로 둘 때는 `bg-surface-2 shadow-none`.
- **설정 섹션 접힘 규칙**: 서버 설정 화면은 섹션을 접지 않고 평탄한 `FeatureSection` 구분선 묶음으로 펼쳐요. 드물거나 파괴적인 옵션만 화면 맨 아래 단 하나의 `FeatureAdvanced`("고급", 기본 닫힘, 상태 비저장)에 넣어요.

### Dialog, Sheet, Toast
- **Dialog**: 오버레이 `bg-black/60 backdrop-blur-sm`, 콘텐츠 `rounded-dialog bg-popover p-6 shadow-2xl`, 푸터 `bg-muted/50 rounded-b-dialog`.
- **ConfirmDialog**: `danger`(기본)/`primary`/`default` 확인 버튼. 로딩 중에는 닫히지 않아요.
- **Toast**: `rounded-card bg-popover shadow-lg`, 아이콘 칩은 상태색 `/10`, 하단 진행 바(`animate-toast-progress`).
- **즉시 스위치 + 되돌리기 토스트**: 설정의 `Switch`(`InstantSwitch` + `useInstantToggle`)는 저장 바를 거치지 않고 즉시 저장하며 `notifyUndoable`(5초, "되돌리기" 액션)을 띄워요. 같은 기능 키로 다시 바꾸면 이전 토스트를 닫아 낡은 되돌리기를 막아요.

### Badges & Status
- **Badge**: `rounded-full px-2.5 py-1 text-xs font-semibold`. 톤은 `default`(`bg-surface-2`), `primary`/`success`/`info`(`/10` 틴트), `warning`/`danger`(**꽉 찬 채움** + `-foreground` 글자), `discord`, `outline`.
- **StatusDot**: `ready`=success, `idle`=warning, `connecting`=info(깜빡임), `disconnected`/`errored`=destructive. 크기 1.5/2/3.

### Notice & Empty states
- **InfoBox**: 박스 없이 `text-sm text-muted-foreground`만. **WarningBox**: `rounded-menu border border-warning/30 bg-warning/5 px-4 py-3 text-warning`, `role="alert"`.
- **EmptyState**: `rounded-card bg-surface-2` 가운데 정렬, 아이콘 칩(`h-11 w-11 rounded-control`, `tone` default/warning/destructive), 제목 `text-sm font-semibold`, 설명, 액션. 목록이 비었을 때는 이걸 써요.
- **Loading**: `Skeleton`/`SkeletonLine`/`SkeletonCard`(`rounded-control-inner bg-muted animate-pulse`), 전체 화면은 `Loader`. 오류는 `ErrorPanel`(인라인) / `ErrorScreen`(전체 화면).

### Navigation pieces
- **SectionLabel**: 메뉴·사이드바 그룹 제목 `px-3 py-1.5 text-xs font-medium text-muted-foreground`.
- **Pagination**: 이전/다음 `ghost` 링크 + `페이지 x / y`.
- **SaveBar**: 모바일은 독 안 저장 행, `md` 이상은 포털 섬 `bg-surface-3 rounded-card shadow-lg py-2 pl-4 pr-2` (Layout 참고). 값 입력 초안만 저장하며, 즉시 스위치는 `commitExternal`로 기준선과 초안의 해당 필드만 갱신해 다른 초안을 건드리지 않아요. 즉시 쓰기 진행 중이거나 `blockedReason`이 있으면 저장 버튼을 잠가요.
- **Sticky Mobile Title Bar**: `lg` 미만 기능 화면(기능 목록 `home` 제외)에서 `PanelHeader`가 뷰포트 위로 벗어나면(`IntersectionObserver`) 포털로 네비바 바로 아래(`top-(--navbar-h)`, `z-(--z-float)`)에 불투명 `bg-background border-b border-border-subtle` 컴팩트 바를 띄워요. `‹` 뒤로가기(`backToList`) + 기능 아이콘 + 제목 + `ChevronsUpDown`(제목 탭 시 기능 시트 열기, 서버 이름 미표시), 터치 대상 `pointer-coarse:min-h-11`, `motionFast`·`EASE_OUT_EXPO`(reduced motion 존중).

### Repeated recipes
- **List row**: `rounded-row px-3 py-2.5 transition-colors duration-fast state-layer` (터치는 `pointer-coarse:active:bg-surface-2`). 활성 내비 행만 `hover:bg-accent`.
- **State layer**: `state-layer` 유틸(`globals.css`)이 배경 위에 hover 8%, 누름·키보드 포커스 10%를 `--state-color`(기본 foreground)로 얹어요. hover는 `@media (hover: hover)`에서만. 내비·목록 행과 `/profile` 계정 행에 쓰고, 카드처럼 표면 단계를 바꾸는 쪽은 `hover:bg-surface-*`를 유지해요. 색이 다르면 `[--state-color:currentColor]` 같이 바꿔요.
- **Navbar 계정 메뉴**: `md` 이상 아바타 메뉴는 `ui/dropdown-menu`(Base UI)라서 화살표 키·포커스·Escape를 기본으로 받아요. 직접 짠 팝오버를 되살리지 않아요.
- **정보 아이콘 (i)**: `MixerInfoTip`처럼 글자 옆 설명 아이콘은 `Button variant="ghost" size="icon-xs"` + `text-muted-foreground hover:text-foreground`, 터치 `pointer-coarse:size-11`. 테두리 있는 `icon` 변형은 쓰지 않아요.
- **Segmented pill**: `rounded-full bg-surface-1 p-1 shadow-lg ring-1 ring-border-subtle`, 선택 칸 `bg-card text-foreground shadow-sm`.
- **Segmented control (폼)**: `rounded-control bg-surface-2 p-0.5`, 선택 칸 뒤로 `bg-surface-3 shadow-sm` 표시기가 미끄러지고 글자는 `text-foreground font-semibold`. 폼 안 값 전환(`SegmentedControl`, `sm`은 `text-xs`). 떠 있는 알약과 달리 바깥 그림자·링은 없어요.
- **Heatmap ramp**: `bg-surface-2` → `bg-primary/25` → `/50` → `/75` → `bg-primary-control`.
- **Progress bar**: 트랙 `h-2 rounded-full bg-surface-1`, 채움 `bg-primary-control`.
- **Tooltip(차트)**: `rounded-control bg-foreground text-background shadow-lg`.

---

## Do's and Don'ts

### Do:
- **Do** 컨트롤 요소에 `shadow-control-boundary`를 사용하여 배경과 3:1 이상의 비텍스트 대비를 충족하세요.
- **Do** 색상 또는 표면 토큰을 수정한 후에는 반드시 `python3 scripts/wcag-contrast-audit.py`를 실행하여 `Unexpected failures: 0`을 확인하세요.
- **Do** 전환 효과에 `transition-control duration-fast`(150ms)를 일관되게 쓰고, 터치 대상은 `pointer-coarse:min-h-11`을 지키세요.
- **Do** 트랙 타이틀은 유효한 URL이 있을 때 새 탭 링크(`<a>`)로 렌더링하세요.
- **Do** 외부 썸네일 이미지(`i.ytimg.com` 등)는 프록시 병목 방지를 위해 `unoptimized` 속성이나 `MockThumbnail` 폴백을 갖춘 `<img>`를 사용하세요.
- **Do** 빈 목록·로딩은 `EmptyState`·`Skeleton*`로, 폼은 `Field`로 통일하세요.

### Don't:
- **Don't** 카드 좌측에 `border-l-4` 같은 두꺼운 단측 강조선을 두지 마세요 (AI 슬롭 패턴 금지). 디스코드 임베드를 흉내 내는 미리보기(`discord/`, `home/previews/`)는 원본 모양이라 예외예요.
- **Don't** 컴포넌트 코드 내부에서 임의의 HEX 색상이나 Tailwind 기본 팔레트(`text-pink-400`)를 인라인으로 하드코딩하지 마세요.
- **Don't** 중립 배경 위에서 `text-primary`를 텍스트 색상으로 직접 쓰지 마세요 (대비 부족, 대신 `text-primary-text` 사용).
- **Don't** 새 코드에 `rounded-lg/xl/md/sm`이나 `rounded-[3px]`를 쓰지 말고 역할별 반경 토큰을 사용하세요.
- **Don't** 로딩 표시로 `animate-pulse`를 단 임시 `div`를 만들지 마세요 (`Skeleton` 사용).

### 알려진 예외 (정리 대상 아님)
- 캔버스·이미지 합성(`greeting-draw.ts`), 컬러 피커(`color-picker.tsx`), 기본 데이터(`guild-stub.ts`), 매니페스트, 디자인 쇼케이스(`app/design/`)는 hex를 직접 써요.
- 플랫폼 브랜드색(소셜 알림 미리보기의 `#9146ff` 등)과 아트워크에서 뽑은 동적 틴트(`now-playing-card.tsx`)도 예외예요.

### 알려진 드리프트 (고칠 후보)
- `src/components/home/hero-stage-dashboard.tsx`, `src/components/error-room.tsx`, `src/components/not-found-game.tsx`의 인라인 hex.
- `src/components/discord/message-builder.tsx`의 `rounded-[3px]`.
- 랜딩 `font-title` 제목의 leading이 1.12~1.2로 흩어져 있어요. `text-foreground`는 `invite-ticket-section` 하나만 빠져 있어요.
