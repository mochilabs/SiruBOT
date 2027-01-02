#!/usr/bin/env node
/**
 * resources/emoji_replacement 이모지 PNG를 생성하는 재사용 가능한 스크립트.
 *
 * - 정사각 이모지: lucide-react의 SVG 노드 데이터(__iconData.node)를 SVG로 만들어 Takumi(@takumi-rs/core)로 그려요.
 *   모든 아이콘을 같은 배율로 그려서 lucide 원본의 크기 비율과 선 굵기를 그대로 유지해요.
 * - 프로그레스바(pb) 셀: filled/empty 색·캡 라운드를 직접 그려요 (pb_mid_end 포함 — mid에서 끝날 때 라운드).
 *
 * 사용법:
 *   node scripts/render-emojis.mjs                               # 정사각 이모지 전부 (임시 출력)
 *   node scripts/render-emojis.mjs --mode=pb                     # 프로그레스바 셀 12종만
 *   node scripts/render-emojis.mjs --mode=all                    # 둘 다
 *   node scripts/render-emojis.mjs --out resources/emoji_replacement   # 리소스에 직접 덮어쓰기
 *   node scripts/render-emojis.mjs --only play,star | --only pb_mid_end,pb_start_half
 *   node scripts/render-emojis.mjs --ink 400 --stroke 2.6        # 파라미터 재정의
 *   node scripts/render-emojis.mjs --list | --dry-run
 *   node scripts/render-emojis.mjs --mode=all --preset=blue --out resources/emoji_replacement
 *       # 서버 테마 세트: accent를 프리셋 색으로 바꾸고 파일명에 `_<프리셋>` 접미사를 붙여요 (분홍은 접미사 없는 기존 이름).
 *       # 프리셋 색·이름의 단일 소스는 packages/utils guildSettingsContract (빌드된 dist를 읽어요).
 *
 * 파라미터 (모두 CLI로 재정의 가능): PARAMS 정의 참조 — ink/accent/stroke/pbHeight/pbWidth/pbCapRadius/pbEmptyColor.
 *   node scripts/render-emojis.mjs --mode=gif --preset=blue --out resources/emoji_replacement   # 움직이는 이모지(ANIMATED_ICONS)
 *
 * 의존성: @takumi-rs/core, @takumi-rs/helpers, lucide-react (repo node_modules에서 탐색).
 * 새 이모지 추가 시: EMOJI_LUCIDE_MAP에 `이름: 'lucide-아이콘'` 한 줄, 맞는 아이콘이 없으면 DRAWN_ICONS에 직접 그려요. pb 셀은 kind/state 조합으로 자동 생성.
 */
import { Renderer } from "@takumi-rs/core";
import { container, image } from "@takumi-rs/helpers";
import { readdir, writeFile, mkdir, readFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const require = createRequire(import.meta.url);

// node_modules 탐색 — root에 없으면 실패. lucide-react가 어디에 hoist돼든 동작.
function resolveModuleDir(name) {
  return dirname(require.resolve(name + "/package.json"));
}
const ICONS_DIR = join(
  resolveModuleDir("lucide-react"),
  "dist",
  "esm",
  "icons",
);

// ── 렌더 파라미터 ──
// CLI로 재정의 가능해요: 아래 PARAMS 정의를 보세요.
const SIZE = 512; // PNG 캔버스

// CLI 지원 파라미터: { key: { def, desc } } — --<key>=<값> 으로 재정의해요.
const PARAMS = {
  ink: {
    def: 450,
    desc: "24칸 중 20칸을 채우는 아이콘(circle-check 등)의 크기 px. 더 작은 아이콘은 같은 배율로 작게 나와요",
  },
  accent: { def: "#ff85c0", desc: "accent 색상(#rrggbb)" },
  // 디스코드는 버튼에서 20px, 작은 글자 옆에서 18px쯤으로 줄여 보여줘요. 이보다 얇으면 선이 2픽셀이 안 돼 번져 보여요.
  stroke: { def: 2.8, desc: "lucide 24-viewbox 기준 스트로크 두께" },
  pbHeight: { def: 143, desc: "프로그레스바 세로 두께 px" },
  pbWidth: { def: 512, desc: "프로그레스바 셀 가로 px" },
  pbCapRadius: {
    def: 0,
    desc: "라운드 엔드 캡 반경 px. 0이면 자동(pbHeight/2)",
  },
  pbPad: {
    def: 0,
    desc: "셀 캔버스 여백 px — 도형은 왼쪽에 붙고 여백은 오른쪽에만 남겨요. start 셀의 왼쪽 여백과는 별개예요",
  },
  pbEmptyColor: { def: "#fbd3e7", desc: "empty 셀 색상(#rrggbb)" },
};

function parseParams(args) {
  const read = (flag) => {
    const eq = args.find((a) => a.startsWith(flag + "="));
    if (eq) return eq.slice(flag.length + 1);
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const out = {};
  for (const [k, { def }] of Object.entries(PARAMS)) {
    const v = read("--" + k);
    if (v === undefined) {
      out[k] = def;
      continue;
    }
    if (typeof def === "number") {
      if (!/^\d+(?:\.\d+)?$/.test(v))
        throw new Error(`--${k} 은 양수여야 해요: "${v}"`);
      out[k] = +v;
    } else if (String(def).startsWith("#")) {
      if (!/^#[0-9a-fA-F]{6}$/.test(v))
        throw new Error(`--${k} 은 #rrggbb여야 해요: "${v}"`);
      out[k] = v.toLowerCase();
    } else out[k] = v;
  }
  return out;
}

const FILLED = new Set(["play", "pause"]); // 면이 주인 아이콘만 fill(나머지는 stroke)

// 물결 수나 별만 다른 아이콘은 상태가 바뀔 때 움직이지 않도록 같은 자리에 맞춰요.
const ALIGN_WITH = { volume_down: "volume_up", volume_muted: "volume_up", autoplay: "autoplay_off" };

// 아이콘 왼쪽 위에 채운 별을 얹고, 별 주변의 선은 비워요.
const STARRED = new Set(["autoplay"]);
const STAR = "M5.5 .5Q6.7 4.3 10.5 5.5Q6.7 6.7 5.5 10.5Q4.3 6.7 .5 5.5Q4.3 4.3 5.5 .5z";

// 꺼짐을 색으로 알리는 이모지예요. 어두운 테마와 밝은 테마에서 모두 보이는 회색이고, 서버 테마 색을 따르지 않아요.
const OFF_GRAY = "#8e9099";
const FIXED_ACCENT = {
  autoplay_off: OFF_GRAY,
  repeat_off: OFF_GRAY,
  status_on: "#23a55a",
  status_wait: "#e8a317",
  status_error: "#f23f43",
  status_off: OFF_GRAY,
  spatial_l0: OFF_GRAY,
  spatial_r0: OFF_GRAY,
};

const path = (d, attrs = "") => `<path d="${d}" ${attrs}/>`;
const dot = (accent) => `<circle cx="12" cy="12" r="8" fill="${accent}" stroke="none"/>`;

// 머리 양쪽으로 퍼지는 물결이에요. 머리에서 가까운 쪽부터 lit개를 켜고 나머지는 회색으로 둬요.
const spatialWaves = (side, lit) => (accent) =>
  [[6.5, 46], [13, 38], [19.5, 30]].map(([r, degrees], index) => {
    const angle = (degrees * Math.PI) / 180;
    const x = (side === "l" ? 23 - r * Math.cos(angle) : 1 + r * Math.cos(angle)).toFixed(2);
    const y = r * Math.sin(angle);
    return path(
      `M${x} ${(12 - y).toFixed(2)}A${r} ${r} 0 0 ${side === "l" ? 0 : 1} ${x} ${(12 + y).toFixed(2)}`,
      `stroke="${index < lit ? accent : OFF_GRAY}" stroke-width="2.3"`,
    );
  });

// lucide에 맞는 아이콘이 없어서 직접 그린 이모지예요. 같은 24칸 격자와 선 굵기를 써요.
// 상태 표시는 색을 구분하기 어려워도 알 수 있게 모양도 서로 달라요.
const DRAWN_ICONS = {
  ...Object.fromEntries(["l", "r"].flatMap((side) => [0, 1, 2, 3].map((lit) => [`spatial_${side}${lit}`, spatialWaves(side, lit)]))),
  ticket: () => [
    path("M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"),
    path("M14.2 8.9v1M14.2 14.1v1"),
  ],
  melt: () => [
    path("M6 16.9A8.7 8.7 0 1 1 21 11.5V18.6a1.9 1.9 0 0 1-3.8 0c0-1.6-1-2.3-2.3-2.3s-2.3.7-2.3 2.3v1.9a1.9 1.9 0 0 1-3.8 0c0-2-1-2.9-2.8-3.6z"),
    path("M9 8v.7M15.3 9.1v.7"),
    path("M8.4 12.1q3 2.6 6.7 1"),
  ],
  sad: (accent) => [
    path("M15.75 21.27A10 10 0 1 1 21.85 13.74"),
    path("M8.5 9v.7M15 9v.7"),
    path("M8 16.3q2.5-2.4 5 0"),
    path("M18.3 13c1.5 1.9 2.1 3 2.1 4.1a2.1 2.1 0 0 1-4.2 0c0-1.1.6-2.2 2.1-4.1z", `fill="${accent}" stroke-width=".6"`),
  ],
  target: () => [
    path("M18.49 10.53A8.4 8.4 0 1 1 13.47 5.51"),
    path("M13.89 15.3A3.8 3.8 0 1 1 8.7 10.11"),
    path("M10.6 13.4L21.2 2.8M17.7 6.3V3M17.7 6.3H21"),
  ],
  dice_edit: (accent) => [
    path("M11.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6.5"),
    path("M19.5 2.3L21.7 4.5L14.2 12L10.4 13.6L12 9.8z", `fill="${accent}" stroke-width="1.8"`),
    path("M7.6 7.6h.01M7.6 16.4h.01M16.4 16.4h.01", 'stroke-width="2.8"'),
  ],
  music_off: () => [
    path("M10.5 17.5V2.5l6 3.3"),
    '<circle cx="6.5" cy="17.5" r="4"/>',
    path("M16.8 14.6l5 5M21.8 14.6l-5 5"),
  ],
  // 곡을 넘기는 arrow_back, arrow_forward와 헷갈리지 않게 세로줄도 삼각형도 없이 꺾인 선만 굵게 그려요.
  page_prev: () => [path("M15.6 4.2L7.8 12l7.8 7.8", 'stroke-width="3.6"')],
  page_next: () => [path("M8.4 4.2L16.2 12l-7.8 7.8", 'stroke-width="3.6"')],
  status_on: (accent) => [dot(accent)],
  status_wait: (accent) => [dot(accent), path("M8 12h.01M12 12h.01M16 12h.01", 'stroke="#3b2800" stroke-width="2.7"')],
  status_error: (accent) => [dot(accent), path("M9.3 9.3l5.4 5.4M14.7 9.3l-5.4 5.4", 'stroke="#fff"')],
  status_off: () => ['<circle cx="12" cy="12" r="6.4" stroke-width="3.2"/>'],
};

// 움직이는 이모지예요. t는 한 바퀴 안의 자리(0~1)이고, 24칸 격자에 그 순간의 그림을 그려요.
// GIF는 반투명을 못 담아서 흐려지는 대신 위치와 크기로만 움직여요.
const ANIMATED_ICONS = {
  // 점 세 개가 왼쪽부터 차례로 튀어 올라요.
  loading: (accent, t) =>
    [4, 12, 20].map((x, index) => {
      const phase = (((t - index * 0.14) % 1) + 1) % 1;
      const lift = phase < 0.5 ? Math.sin((phase / 0.5) * Math.PI) : 0;
      return `<circle cx="${x}" cy="${(15.5 - lift * 7).toFixed(3)}" r="${(3 + lift * 0.4).toFixed(3)}" fill="${accent}" stroke="none"/>`;
    }),
};
const GIF = { size: 256, frames: 24, fps: 20 };

// Takumi는 투명한 GIF에서도 앞 장면을 지우지 않아 그림이 겹쳐요. 장면마다 지우라는 표시(disposal 2)로 바꿔요.
function clearBetweenFrames(gif) {
  const colorTable = (packed) => (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);
  const skipBlocks = (at) => {
    while (gif[at] !== 0) at += gif[at] + 1;
    return at + 1;
  };
  let at = 13 + colorTable(gif[10]);
  while (gif[at] !== 0x3b) {
    if (gif[at] === 0x21) {
      if (gif[at + 1] === 0xf9) gif[at + 3] = (gif[at + 3] & ~0x1c) | (2 << 2);
      at = skipBlocks(at + 2);
    } else if (gif[at] === 0x2c) at = skipBlocks(at + 11 + colorTable(gif[at + 9]));
    else throw new Error(`읽을 수 없는 GIF 블록: ${gif[at]}`);
  }
  return gif;
}

async function renderGif(draw, params) {
  const { size, frames, fps } = GIF;
  const scenes = Array.from({ length: frames }, (_, frame) => ({
    node: image({ src: svgDataUri(iconSvg(draw(params.accent, frame / frames), false, params, size)), style: { width: size, height: size } }),
    durationMs: 1000 / fps,
  }));
  return clearBetweenFrames(Buffer.from(await renderer.renderAnimation({ scenes, width: size, height: size, fps, format: "gif" })));
}

// 이모지 이름 → lucide 아이콘(kebab-case). 새 이모지 추가 시 여기 한 줄만.
const EMOJI_LUCIDE_MAP = {
  arrow_back: "skip-back",
  arrow_forward: "skip-forward",
  arrow_up: "arrow-up",
  arrow_down: "arrow-down",
  artist: "disc-3",
  cd: "disc",
  headphone: "headphones",
  music_note: "music",
  music_notes: "music-2",
  play: "play",
  pause: "pause",
  stop: "square",
  repeat: "repeat",
  repeat_one: "repeat-1",
  repeat_off: "repeat",
  shuffle: "shuffle",
  queue: "list-music",
  up_next: "list-video",
  autoplay: "list-music",
  autoplay_off: "list-music",
  volume_up: "volume-2",
  volume_down: "volume-1",
  volume_muted: "volume-x",
  radio_wave: "radio",
  mic: "mic",
  spectrum: "audio-lines",
  chapter: "clapperboard",
  film: "film",
  video: "video",
  camera: "camera",
  star: "star",
  sparkle: "sparkles",
  success: "circle-check",
  error: "circle-x",
  warning: "triangle-alert",
  info: "info",
  bulb: "lightbulb",
  heart: "heart",
  broken_heart: "heart-crack",
  fire: "flame",
  boom: "sparkles",
  crown: "crown",
  gem: "gem",
  coin: "coins",
  money: "banknote",
  party: "party-popper",
  cake: "cake",
  smile: "smile",
  mask: "drama",
  robot: "bot",
  user: "user",
  people: "users",
  cat: "cat",
  wave: "hand",
  fist: "hand-fist",
  fist_bump: "hand-fist",
  sleep: "bed",
  trophy: "trophy",
  calendar: "calendar",
  clock: "clock",
  hourglass: "hourglass",
  sun: "sun",
  moon: "moon",
  cloudy: "cloud",
  rain: "cloud-rain",
  sun_cloud: "cloud-sun",
  windy: "wind",
  drop: "droplet",
  thermo: "thermometer",
  trash: "trash-2",
  folder: "folder",
  clipboard: "clipboard",
  scroll: "scroll-text",
  key: "key",
  link: "link",
  lock: "lock",
  shield: "shield",
  eye: "eye",
  tools: "wrench",
  scissors: "scissors",
  palette: "palette",
  radio: "radio",
  gamepad: "gamepad-2",
  dice: "dices",
  crystal_ball: "eye",
  clover: "clover",
  sprout: "sprout",
  bell: "bell",
  megaphone: "megaphone",
  speech: "message-circle",
  inbox_tray: "inbox",
  plus: "plus",
  pin: "pin",
  globe: "globe",
  dashboard: "layout-dashboard",
  mag: "search",
  frame: "frame",
  box: "box",
  id: "badge",
  end_flag: "flag-triangle-right",
  chart: "bar-chart-3",
  flash: "zap",
  house: "house",
  disk: "hard-drive",
  bag: "shopping-bag",
  help: "circle-question-mark",
  plane: "plane",
  source: "book-open",
};

// lucide 아이콘 파일에서 SVG 노드 데이터를 읽어와요. 별칭(다른 파일 re-export)이면 재귀 해석.
async function loadIconNodes(icon, depth = 0) {
  if (depth > 5) throw new Error(`alias depth exceeded for ${icon}`);
  const mod = await import(join(ICONS_DIR, icon + ".mjs"));
  const data = mod.__iconData || mod.default?.__iconData;
  if (data && data.node) return data.node;
  const src = await readFile(join(ICONS_DIR, icon + ".mjs"), "utf-8");
  const alias = src.match(/from '\.\/([a-z0-9-]+)\.mjs'/);
  if (alias) return loadIconNodes(alias[1], depth + 1);
  throw new Error(`no node data for ${icon}`);
}

// lucide SVG 노드를 SVG 요소 문자열로 바꿔요. lucide가 쓰는 7종 태그(path/circle/rect/line/ellipse/polyline/polygon)를 지원해요.
// 알 수 없는 태그는 건너뛰고 { skipped }를 돌려줘요. 속성은 SVG 그대로 넘기므로 fill-rule(evenodd 등)도 유지돼요.
const SVG_TAGS = new Set(["path", "circle", "rect", "line", "ellipse", "polyline", "polygon"]);
function nodeToSvg(tag, attrs) {
  if (!SVG_TAGS.has(tag)) return { skipped: tag };
  const attrText = Object.entries(attrs)
    .filter(([k]) => k !== "key")
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join(" ");
  return { svg: `<${tag} ${attrText}/>` };
}

// 아이콘이 없는 줄을 다른 줄과 맞출 때 자리만 차지하는 투명한 이모지예요.
const TRANSPARENT = new Set(["pad"]);

const isKnownIcon = (name) => Boolean(EMOJI_LUCIDE_MAP[name] || DRAWN_ICONS[name] || TRANSPARENT.has(name));

async function loadShapes(name, accent) {
  if (DRAWN_ICONS[name]) return { shapes: DRAWN_ICONS[name](accent), skipped: [] };
  return iconShapes(await loadIconNodes(EMOJI_LUCIDE_MAP[name]));
}

// Takumi 렌더러 하나를 재사용해요 (폰트가 필요 없는 도형·SVG만 그려요).
const renderer = new Renderer();

const svgDataUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

// 24×24 viewBox 기준 lucide 아이콘 SVG — filled면 면만, 아니면 스트로크만 그려요.
function iconSvg(shapes, filled, params, px) {
  const paint = filled
    ? `fill="${params.accent}" stroke="none"`
    : `fill="none" stroke="${params.accent}" stroke-width="${params.stroke}" stroke-linecap="round" stroke-linejoin="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${px}" height="${px}" ${paint}>${shapes.join("")}</svg>`;
}

function starShapes(shapes, params) {
  return [
    `<mask id="star" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none"/><path d="${STAR}" fill="#000" stroke="#000" stroke-width="4"/></mask>`,
    `<g mask="url(#star)">${shapes.join("")}</g>`,
    `<path d="${STAR}" fill="${params.accent}" stroke-width="1"/>`,
  ];
}

const PROBE = 1024; // ink 측정용 임시 캔버스

function iconShapes(nodes) {
  const parts = nodes.map(([tag, attrs]) => nodeToSvg(tag, attrs));
  return {
    shapes: parts.filter((p) => p.svg).map((p) => p.svg),
    skipped: parts.filter((p) => p.skipped).map((p) => p.skipped),
  };
}

// 아이콘이 실제로 칠해지는 범위(알파 > 16)를 재요. 빈 아이콘이면 null.
async function measureInk(shapes, filled, params) {
  const pixels = Buffer.from(
    await renderer.render(
      image({ src: svgDataUri(iconSvg(shapes, filled, params, PROBE)), style: { width: PROBE, height: PROBE } }),
      { width: PROBE, height: PROBE, format: "raw" },
    ),
  );
  let minX = PROBE,
    maxX = 0,
    minY = PROBE,
    maxY = 0;
  for (let y = 0; y < PROBE; y++)
    for (let x = 0; x < PROBE; x++)
      if (pixels[(y * PROBE + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  if (maxX <= minX) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

// 아이콘을 모두 같은 배율로 SIZE 캔버스에 그려요. ink를 가운데에 놓고, alignShapes가 있으면 그 아이콘의 자리에 맞춰요.
async function renderIconPng(drawn, filled, params, { alignShapes, starred } = {}) {
  const shapes = starred ? starShapes(drawn, params) : drawn;
  const ink = await measureInk(shapes, filled, params);
  if (!ink) return null;
  const place = alignShapes ? await measureInk(alignShapes, filled, params) : ink;
  const full = Math.round((params.ink * 24) / (20 + params.stroke)); // viewBox 24칸 전체의 px
  const s = full / PROBE;
  const destX = (SIZE - place.width * s) / 2;
  const destY = (SIZE - place.height * s) / 2;
  const node = container({
    style: { width: SIZE, height: SIZE, position: "relative" },
    children: [
      image({
        src: svgDataUri(iconSvg(shapes, filled, params, full)),
        style: { position: "absolute", left: destX - place.x * s, top: destY - place.y * s, width: full, height: full },
      }),
    ],
  });
  return Buffer.from(await renderer.render(node, { width: SIZE, height: SIZE, format: "png" }));
}

/*
 * 프로그레스바 셀 생성. 기존 pb_*.png(512×110 full-bleed, 시작/끝 캡 라운드, filled #ff85c0, empty #fbd3e7)를 재현해요.
 * pb_mid_end: 진행바의 마지막 채워진 세그먼트가 mid일 때 — accent 끝을 오른쪽으로 둥글게 처리해 자연스러운 종단을 만들어요.
 *   mid_end_filled=오른쪽 둥근 채움, mid_end_half=왼쪽 절반 채움(끝 둥글게), mid_end_empty=빈 mid(사각).
 * end 셀은 오른쪽 라우드, start 셀은 왼쪽 라우드, mid는 사각이에요.
 * start 셀은 아이콘과 같은 왼쪽 여백을 둬서, 윗줄·아랫줄 맨 앞의 아이콘과 바의 시작이 같은 선에 와요. 나머지 셀은 틈 없이 이어져요.
 * kind: 'start' | 'mid' | 'end' | 'mid_end', state: 'filled' | 'half' | 'empty'
 */
async function renderProgressBarCell(kind, state, params) {
  const W = params.pbWidth;
  const H = params.pbHeight;
  // 기존 110px pb 캡 라우드 비율(≈48/110) 유지. pbCapRadius=0이면 자동.
  const r =
    params.pbCapRadius > 0 ? params.pbCapRadius : Math.round(H * 0.43636);
  const leftCap = kind === "start"; // start만 왼쪽 라우드
  const rightCap = kind === "end" || kind === "mid_end"; // end·mid_end는 오른쪽 라우드

  // 셀 여백 — 도형은 왼쪽에 붙이고 여백은 오른쪽에만 남겨 셀들이 왼쪽 기준으로 이어져요.
  const startX = kind === "start" ? Math.round((W * (SIZE - params.ink)) / 2 / SIZE) : 0;
  const innerW = W - startX - Math.max(0, params.pbPad);

  // 한쪽 모서리만(또는 양쪽) 라운드된 사각형 — 왼쪽=왼쪽 두 모서리, 오른쪽=오른쪽 두 모서리.
  const box = (left, width, color, roundLeft, roundRight) => {
    const rr = Math.min(r, H / 2, width / 2);
    return container({
      style: {
        position: "absolute",
        left,
        top: 0,
        width,
        height: H,
        backgroundColor: color,
        borderTopLeftRadius: roundLeft ? rr : 0,
        borderBottomLeftRadius: roundLeft ? rr : 0,
        borderTopRightRadius: roundRight ? rr : 0,
        borderBottomRightRadius: roundRight ? rr : 0,
      },
    });
  };

  // 1) 빈 배경: start는 왼쪽, end는 오른쪽만 둥글게 — mid·mid_end는 사각 그대로예요.
  const layers = [box(startX, innerW, params.pbEmptyColor, leftCap, kind === "end")];
  // 2) 채워진(accent) 면: filled는 전체 폭, half는 절반(오른쪽 끝은 항상 둥글게)을 배경 위에 덮어요.
  if (state === "filled") layers.push(box(startX, innerW, params.accent, leftCap, rightCap));
  else if (state === "half") layers.push(box(startX, Math.round(innerW / 2), params.accent, leftCap, true));

  const node = container({ style: { width: W, height: H, position: "relative" }, children: layers });
  return Buffer.from(await renderer.render(node, { width: W, height: H, format: "png" }));
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const eq = args.find((a) => a.startsWith(flag + "="));
    if (eq) return eq.slice(flag.length + 1);
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const params = parseParams(args);
  // 서버 테마 세트 — accent와 파일명 접미사를 계약에서 가져와요 (분홍은 접미사 없음).
  const { THEME_PRESET_HEX, THEME_PRESET_DEFAULT, THEME_PRESETS } = await import(
    pathToFileURL(join(REPO_ROOT, "packages", "utils", "dist", "guildSettingsContract.js")).href
  );
  const presetArg = getArg("--preset");
  let suffix = "";
  if (presetArg) {
    if (!THEME_PRESET_HEX[presetArg])
      throw new Error(`알 수 없는 프리셋: ${presetArg} (${THEME_PRESETS.join(", ")})`);
    params.accent = THEME_PRESET_HEX[presetArg];
    // 진행바 빈 트랙도 프리셋 색을 따라가요 — 기본 분홍(#ff85c0 → #fbd3e7)과 같은 비율(흰색에 accent 37%)로 섞어요.
    if (!args.some((a) => a.startsWith("--pbEmptyColor"))) {
      const ch = (i) => parseInt(params.accent.slice(1 + i * 2, 3 + i * 2), 16);
      const mix = (c) => Math.round(255 - (255 - c) * 0.37).toString(16).padStart(2, "0");
      params.pbEmptyColor = `#${mix(ch(0))}${mix(ch(1))}${mix(ch(2))}`;
    }
    if (presetArg !== THEME_PRESET_DEFAULT) suffix = `_${presetArg}`;
  }
  const themeSuffixes = THEME_PRESETS.filter((p) => p !== THEME_PRESET_DEFAULT).map((p) => `_${p}`);
  const srcDir = join(REPO_ROOT, "resources", "emoji_replacement");
  const outDir = resolve(
    REPO_ROOT,
    getArg("--out") || join("/tmp", "emoji_regen"),
  );
  const mode = getArg("--mode") || "icons"; // icons | pb | gif | all
  const only = getArg("--only")
    ?.split(",")
    .map((s) => s.trim());
  const dryRun = args.includes("--dry-run");

  // ── 진행바(pb) 모드 ──────────────────────────────────────────────────────────
  if (mode === "pb" || mode === "all") {
    // kind×state 12종: pb_<start|mid|end|mid_end>_<filled|half|empty>
    const kinds = ["start", "mid", "end", "mid_end"];
    const states = ["filled", "half", "empty"];
    let cells = [];
    for (const k of kinds) for (const s of states) cells.push([k, s]);
    if (only) cells = cells.filter(([k, s]) => only.includes(`pb_${k}_${s}`));
    if (dryRun) {
      console.log(`[pb] 대상 ${cells.length}종 → ${outDir}`);
      console.log(cells.map(([k, s]) => `pb_${k}_${s}`).join(", "));
    } else {
      await mkdir(outDir, { recursive: true });
      let cnt = 0;
      for (const [k, s] of cells) {
        await writeFile(
          join(outDir, `pb_${k}_${s}${suffix}.png`),
          await renderProgressBarCell(k, s, params),
        );
        cnt++;
      }
      console.log(
        `[pb] 완료: ${cnt}종 (두께 ${params.pbHeight}px, 캡 ${params.pbCapRadius || Math.round(params.pbHeight * 0.43636)}px) → ${outDir}`,
      );
    }
    if (mode === "pb") return;
  }

  if (mode === "gif" || mode === "all") {
    const targets = Object.entries(ANIMATED_ICONS).filter(([name]) => !only || only.includes(name));
    if (!dryRun) {
      await mkdir(outDir, { recursive: true });
      for (const [name, draw] of targets) await writeFile(join(outDir, `${name}${suffix}.gif`), await renderGif(draw, params));
    }
    console.log(`[gif] ${dryRun ? "대상" : "완료"}: ${targets.length}종 → ${outDir}`);
    if (mode === "gif") return;
  }

  // ── 정사각 이모지(lucide) 모드 ──────────────────────────────────────────────
  // 정사각 이름 = 리소스 폴더의 pb_ 아닌 png 파일명 ∩ 매핑 테이블 키 (+ --only로 지정한 유효 이름)
  const pngNames = (await readdir(srcDir))
    .filter((f) => f.endsWith(".png") && !f.startsWith("pb_"))
    .map((f) => f.replace(".png", ""))
    // 이미 생성된 테마 세트(`name_blue`)는 원본 이름 목록에서 빼요.
    .filter((n) => !themeSuffixes.some((sfx) => n.endsWith(sfx)));
  const candidateNames = only
    ? Array.from(new Set([...pngNames, ...only]))
    : pngNames;
  let names = candidateNames.filter(isKnownIcon);
  const unmapped = pngNames.filter((n) => !isKnownIcon(n));
  if (unmapped.length)
    console.warn(
      `경고: 매핑 없는 이름 ${unmapped.length}개 건너뜀 — ${unmapped.join(", ")}`,
    );
  if (only) names = names.filter((n) => only.includes(n));
  if (suffix) names = names.filter((n) => !FIXED_ACCENT[n] && !TRANSPARENT.has(n));

  if (args.includes("--list")) {
    console.log(names.sort().join("\n"));
    return;
  }
  if (dryRun) {
    console.log(
      `[icons] 대상 ${names.length}종 (ink ${params.ink}px, accent ${params.accent}) → ${outDir}`,
    );
    console.log(names.sort().join(", "));
    return;
  }

  await mkdir(outDir, { recursive: true });
  let ok = 0,
    filled = 0,
    fail = 0;
  for (const name of names) {
    try {
      if (TRANSPARENT.has(name)) {
        const empty = container({ style: { width: SIZE, height: SIZE } });
        await writeFile(join(outDir, `${name}.png`), await renderer.render(empty, { width: SIZE, height: SIZE, format: "png" }));
        ok++;
        continue;
      }
      const isFilled = FILLED.has(name);
      if (isFilled) filled++;
      const accent = FIXED_ACCENT[name] ?? params.accent;
      const { shapes, skipped } = await loadShapes(name, accent);
      const png = await renderIconPng(
        shapes,
        isFilled,
        { ...params, accent },
        {
          alignShapes: ALIGN_WITH[name] && (await loadShapes(ALIGN_WITH[name], accent)).shapes,
          starred: STARRED.has(name),
        },
      );
      if (!png)
        throw new Error(`빈 아이콘(ink 없음) — 미지원 태그만 있거나 노드 없음`);
      await writeFile(join(outDir, name + suffix + ".png"), png);
      if (skipped.length)
        console.warn(`경고 ${name}: 미지원 태그 ${skipped.join(",")} 건너뜀`);
      ok++;
    } catch (e) {
      console.error(`FAIL ${name}(${EMOJI_LUCIDE_MAP[name] ?? "직접 그림"}): ${e.message}`);
      fail++;
    }
  }
  console.log(
    `[icons] 완료: ${ok} 렌더링 (${filled} fill, ${ok - filled} stroke), 실패 ${fail} → ${outDir}`,
  );
}

await main();
