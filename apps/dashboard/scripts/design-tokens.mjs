#!/usr/bin/env node
/**
 * tokens.json(W3C DTCG 2025.10) 생성기. src/app/globals.css가 단일 소스이고, tokens.json은 그 기계용 사본이에요.
 *
 * 사용: yarn workspace @sirubot/dashboard tokens (globals.css의 토큰을 바꾼 뒤 다시 실행해 커밋)
 * 감시: src/design-tokens.guard.test.ts가 커밋된 tokens.json과 다시 만든 결과가 다르면 실패해요.
 *
 * - 라이트 값은 $value, .dark에서 달라지는 값은 $extensions["org.sirubot.mode"].dark에 둬요.
 * - 색은 @theme의 --color-* 중 양쪽 모드가 hex나 다른 색 토큰 참조인 것만 담아요(color-mix 보조 토큰은 빠져요).
 * - typography 합성 토큰은 CSS 변수가 아니라 컴포넌트 클래스(PageHeader, CardTitle 등)에서 온 값이라 여기 상수로 둬요.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DASHBOARD = resolve(import.meta.dirname, "..");
export const GLOBALS_CSS = join(DASHBOARD, "src/app/globals.css");
export const TOKENS_JSON = join(DASHBOARD, "tokens.json");

const MODE_EXT = "org.sirubot.mode";
const CSS_EXT = "org.sirubot.css";
const RESPONSIVE_EXT = "org.sirubot.responsive";

const COLOR_DESCRIPTIONS = {
	background: "Page canvas (M3 surface).",
	"surface-1": "Cards, panels, dialogs, toasts (M3 surface-container-low).",
	"surface-2": "Inset boxes, secondary controls, list-row hover (M3 surface-container).",
	"surface-3": "Hover lift for neutral controls, the md+ SaveBar (M3 surface-container-high).",
	brand: "Siru pink. The one accent.",
	"primary-control": "Primary action fill, checked switch, slider fill.",
	"primary-text": "Pink-family text on neutral surfaces. Use instead of text-primary.",
	accent: "The single selection surface: active nav indicator, selected option, chip, emoji (M3 secondary-container).",
	"border-strong": "Control boundary (inset 1px). 3:1 on surface-1 and background.",
	ring: "Focus ring. Light uses a darker pink because brand misses 3:1 on light surfaces.",
	"switch-thumb": "Switch thumb, white in both modes.",
	"dot-neutral": "Neutral status-dot fill; never use muted-foreground as a fill directly.",
	"discord-bg": "Discord look-alike previews only, never app UI.",
};

const SHADOW_DESCRIPTIONS = {
	"elev-1": "shadow-sm. Cards at rest.",
	"elev-2": "shadow-md. Raised cards, CTA hover lift.",
	"elev-3": "shadow-lg. Toasts, mobile dock, mini player, now-playing bar, SaveBar.",
	"elev-5": "shadow-2xl. Dialogs, sheets, dropdown, select and popover panels.",
	"control-boundary": "shadow-control-boundary. Inset 1px outline for inputs, selects, secondary buttons, switch and slider tracks.",
	"control-boundary-invalid": "aria-invalid controls.",
};

const LAYOUT_DESCRIPTIONS = {
	"navbar-h": "Sticky top navbar height; scroll-padding and sticky offsets follow it.",
	"tabbar-h": "Mobile dock tab row.",
	"dock-inset": "Gap between the floating dock and the screen edges.",
	"dock-max-w": "Max width of the dock and the bars that float above it.",
	"page-margin": "Side padding of Container, navbar and footer.",
	"page-max-xl": "Container wide at xlarge (server settings with the preview pane).",
	"pane-gap": "Gap between ListDetailLayout and SupportingPaneLayout panes.",
	"pane-list": "List pane of ListDetailLayout.",
	"pane-support": "Supporting pane (player search/history, xlarge preview pane).",
};

const TAILWIND_BREAKPOINTS = { sm: "40rem", md: "48rem", lg: "64rem" };

const FONT_NAMES = {
	"var(--font-pretendard)": "Pretendard Variable",
	"var(--font-pretendard-jp)": "Pretendard JP Variable",
	"var(--font-black-han-sans)": "Black Han Sans",
};

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "");
const declarations = (body) =>
	Object.fromEntries([...stripComments(body).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().replace(/\s+/g, " ")]));

function topLevelBlocks(css, selector) {
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const blocks = [...css.matchAll(new RegExp(`^${escaped} \\{([\\s\\S]*?)^\\}`, "gm"))];
	return Object.assign({}, ...blocks.map((m) => declarations(m[1])));
}

function mediaRootBlocks(css) {
	return [...css.matchAll(/^@media \(min-width: ([\d.]+(?:rem|px))\) \{\s*:root \{([^}]*)\}\s*\}/gm)].map((m) => ({ minWidth: m[1], decls: declarations(m[2]) }));
}

const themeDeclarations = (css) => Object.assign({}, ...[...css.matchAll(/^@theme(?: inline)? \{([\s\S]*?)^\}/gm)].map((m) => declarations(m[1])));

function dimension(raw) {
	const m = String(raw).match(/^(-?[\d.]+)(px|rem)$/);
	if (!m) throw new Error(`Not a px/rem dimension: ${raw}`);
	return { value: Number(m[1]), unit: m[2] };
}
const withDescription = (token, description) => (description ? { ...token, $description: description } : token);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const varName = (raw) => raw.match(/^var\(--([\w-]+)\)$/)?.[1];
const isHex = (raw) => /^#[0-9a-fA-F]{6}$/.test(raw ?? "");

function hexColor(hex) {
	const h = hex.toLowerCase();
	const components = [1, 3, 5].map((i) => Math.round((parseInt(h.slice(i, i + 2), 16) / 255) * 10000) / 10000);
	return { colorSpace: "srgb", components, hex: h };
}

function colorTokens(theme, light, dark) {
	const raw = {};
	for (const [key, value] of Object.entries(theme)) {
		if (!key.startsWith("--color-")) continue;
		const name = key.slice("--color-".length);
		if (isHex(value)) raw[name] = { light: value, dark: value };
		else if (varName(value) === name) raw[name] = { light: light[`--${name}`], dark: dark[`--${name}`] };
	}
	// A theme color may point at a variable Tailwind never sees (--brand); pull those sources in too.
	for (let pending = Object.values(raw); pending.length; ) {
		const sources = pending.flatMap(({ light: l, dark: d }) => [varName(l ?? ""), varName(d ?? "")]).filter((n) => n && !raw[n] && isHex(light[`--${n}`]));
		pending = [...new Set(sources)].map((n) => (raw[n] = { light: light[`--${n}`], dark: dark[`--${n}`] }));
	}
	const usable = (value, names) => isHex(value) || names.has(varName(value ?? ""));
	let names = new Set(Object.keys(raw).filter((n) => [raw[n].light, raw[n].dark].every((v) => isHex(v) || varName(v ?? ""))));
	for (let changed = true; changed; ) {
		const next = new Set([...names].filter((n) => usable(raw[n].light, names) && usable(raw[n].dark, names)));
		changed = next.size !== names.size;
		names = next;
	}

	const toValue = (value) => (isHex(value) ? hexColor(value) : `{color.${varName(value)}}`);
	const group = { $type: "color", $description: `Light theme values in $value; the .dark override sits in $extensions["${MODE_EXT}"].dark when it differs.` };
	for (const name of Object.keys(raw).filter((n) => names.has(n))) {
		const lightValue = toValue(raw[name].light);
		const darkValue = toValue(raw[name].dark);
		const token = withDescription({ $value: lightValue }, COLOR_DESCRIPTIONS[name]);
		if (!same(lightValue, darkValue)) token.$extensions = { [MODE_EXT]: { dark: darkValue } };
		group[name] = token;
	}
	return group;
}

function splitTopLevelCommas(text) {
	const parts = [];
	let depth = 0;
	let current = "";
	for (const ch of text) {
		if (ch === "(") depth++;
		if (ch === ")") depth--;
		if (ch === "," && depth === 0) {
			parts.push(current.trim());
			current = "";
		} else current += ch;
	}
	if (current.trim()) parts.push(current.trim());
	return parts;
}

function shadowValue(raw) {
	const layers = splitTopLevelCommas(raw).map((layer) => {
		const inset = layer.startsWith("inset ");
		const rest = layer.replace(/^inset\s+/, "");
		const rgb = rest.match(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/);
		const ref = rest.match(/var\(--([\w-]+)\)/)?.[1];
		if (!rgb && !ref) throw new Error(`Unsupported shadow color: ${layer}`);
		const lengths = rest.replace(/rgb\([^)]*\)|var\([^)]*\)/, "").trim().split(/\s+/).map((v) => (v === "0" ? "0px" : v));
		const [offsetX, offsetY, blur, spread = "0px"] = lengths;
		const color = rgb
			? { colorSpace: "srgb", components: rgb.slice(1, 4).map((n) => Number(n) / 255), alpha: Number(rgb[4]), hex: "#000000" }
			: `{color.${ref}}`;
		return { color, offsetX: dimension(offsetX), offsetY: dimension(offsetY), blur: dimension(blur), spread: dimension(spread), ...(inset ? { inset: true } : {}) };
	});
	return layers.length === 1 ? layers[0] : layers;
}

function shadowTokens(light, dark) {
	const group = { $type: "shadow" };
	const names = Object.keys(light)
		.filter((k) => /^--(elev-\d+|control-boundary(-invalid)?)$/.test(k))
		.map((k) => k.slice(2));
	for (const name of names) {
		const lightValue = shadowValue(light[`--${name}`]);
		const darkValue = shadowValue(dark[`--${name}`]);
		const token = withDescription({ $value: lightValue }, SHADOW_DESCRIPTIONS[name]);
		if (!same(lightValue, darkValue)) token.$extensions = { [MODE_EXT]: { dark: darkValue } };
		group[name] = token;
	}
	return group;
}

function motionTokens(light) {
	const duration = { $type: "duration" };
	const easing = { $type: "cubicBezier" };
	for (const set of ["spatial", "effects"]) {
		for (const speed of ["fast", "default", "slow"]) {
			duration[`${set}-${speed}`] = { $value: { value: Number(light[`--motion-${set}-${speed}`].replace("ms", "")), unit: "ms" } };
			easing[`${set}-${speed}`] = { $value: light[`--ease-${set}-${speed}`].match(/cubic-bezier\(([^)]+)\)/)[1].split(",").map((n) => Number(n.trim())) };
		}
	}
	for (const [alias, target] of [["fast", "effects-fast"], ["base", "effects-default"], ["slow", "effects-slow"]]) {
		duration[alias] = { $value: `{motion.duration.${target}}` };
	}
	easing.standard = { $value: "{motion.easing.effects-default}" };
	return {
		$description: "M3 Expressive. Spatial (transform, slight overshoot) vs effects (color, opacity, shadow, no overshoot). duration-fast/base/slow alias the effects set.",
		duration,
		easing,
	};
}

function fontFamilies(light) {
	const stack = splitTopLevelCommas(light["--font-stack"]).map((part) => FONT_NAMES[part] ?? part.replace(/^"|"$/g, ""));
	return {
		$type: "fontFamily",
		sans: { $value: stack, $description: "font-sans: body and every app-screen heading." },
		title: { $value: [FONT_NAMES["var(--font-black-han-sans)"], ...stack], $description: "font-title: landing (components/home) h1/h2 at text-2xl and up only. Single 400 weight." },
	};
}

function typographyToken(family, sizeRem, fontWeight, lineHeight, emTracking, description) {
	return {
		$value: {
			fontFamily: `{fontFamily.${family}}`,
			fontSize: { value: sizeRem, unit: "rem" },
			fontWeight,
			letterSpacing: { value: Math.round(sizeRem * 16 * emTracking * 100) / 100, unit: "px" },
			lineHeight,
		},
		$description: description,
		$extensions: { [CSS_EXT]: { letterSpacing: `${emTracking}em` } },
	};
}

const TYPOGRAPHY = {
	$type: "typography",
	display: typographyToken("title", 3.5, 400, 1.18, -0.04, "Landing hero h1. clamp(2.5rem, 12vw, 3rem) below sm, text-5xl at sm, 3.5rem at lg."),
	headline: typographyToken("title", 3, 400, 1.15, -0.02, "Landing section h2 (text-3xl to text-5xl, leading 1.12-1.2)."),
	"page-title": typographyToken("sans", 3, 700, 1, -0.02, "PageHeader h1: text-3xl, sm:text-4xl, lg:text-5xl, bold."),
	title: typographyToken("sans", 1.125, 700, 1.25, -0.025, "CardTitle and dialog titles (text-lg bold leading-tight). PageSection h2 is the same size at 600."),
	body: typographyToken("sans", 0.9375, 400, 1.6, -0.01, "text-sm: descriptions, form controls, table rows."),
	caption: typographyToken("sans", 0.8125, 500, 1.54, -0.01, "text-xs: labels, badges, footer, meta."),
	label: typographyToken("sans", 0.75, 500, 1.33, -0.01, "text-2xs: select group labels and other 12px text."),
};

const SPACING = {
	$type: "dimension",
	$description: "Rhythm steps used across the dashboard (Tailwind 4px grid).",
	...Object.fromEntries(Object.entries({ xs: "4px", sm: "8px", md: "16px", lg: "24px", xl: "32px" }).map(([k, v]) => [k, { $value: dimension(v) }])),
};

export function buildDesignTokens(css) {
	const light = topLevelBlocks(css, ":root");
	const dark = { ...light, ...topLevelBlocks(css, ".dark") };
	const theme = themeDeclarations(css);

	const fontSize = {
		$type: "dimension",
		$description: "Tailwind text-* overrides: one step larger than the default scale for Korean legibility. Unlisted steps use the Tailwind defaults.",
	};
	for (const key of Object.keys(theme)) {
		const m = key.match(/^--text-([\w]+)$/);
		if (m) fontSize[m[1]] = { $value: dimension(theme[key]), $extensions: { [CSS_EXT]: { lineHeight: theme[`${key}--line-height`] } } };
	}

	const radius = {
		$type: "dimension",
		$description: "Role-based radius (rounded-*). rounded-guild (Discord server icons) is a percentage, which DTCG dimensions cannot hold; it lives in $extensions.",
		$extensions: { [CSS_EXT]: { guild: theme["--radius-guild"], full: "9999px" } },
	};
	for (const key of Object.keys(light)) {
		if (key.startsWith("--r-")) radius[key.slice(4)] = { $value: dimension(light[key]) };
	}

	const zIndex = { $type: "number", $description: "Use z-(--z-*) in classes, never a raw number." };
	for (const key of Object.keys(light)) {
		const m = key.match(/^--z-([\w-]+)$|^--([\w-]+)-z$/);
		if (m) zIndex[m[1] ?? m[2]] = { $value: Number(light[key]) };
	}

	const breakpointRems = { ...TAILWIND_BREAKPOINTS };
	for (const key of Object.keys(theme)) {
		if (key.startsWith("--breakpoint-")) breakpointRems[key.slice("--breakpoint-".length)] = theme[key];
	}
	const breakpoint = {
		$type: "dimension",
		$description: "M3 window classes: compact <600, medium 600-839, expanded 840-1199, large 1200-1599, xlarge 1600+. sm/md/lg are Tailwind defaults; md is where the mobile dock gives way to the top navbar.",
		...Object.fromEntries(Object.entries(breakpointRems).map(([k, v]) => [k, { $value: dimension(v) }])),
	};

	const breakpointName = Object.fromEntries(Object.entries(breakpointRems).map(([k, v]) => [v, k]));
	const layout = { $type: "dimension" };
	for (const name of Object.keys(LAYOUT_DESCRIPTIONS)) {
		const token = withDescription({ $value: dimension(light[`--${name}`]) }, LAYOUT_DESCRIPTIONS[name]);
		const responsive = Object.fromEntries(
			mediaRootBlocks(css)
				.filter((block) => block.decls[`--${name}`])
				.map((block) => [breakpointName[block.minWidth] ?? block.minWidth, block.decls[`--${name}`]]),
		);
		if (Object.keys(responsive).length) token.$extensions = { [RESPONSIVE_EXT]: responsive };
		layout[name] = token;
	}

	return {
		$description: "SiruBOT dashboard design tokens (DTCG 2025.10). Generated from src/app/globals.css by scripts/design-tokens.mjs; globals.css stays the source of truth and DESIGN.md explains how to use them.",
		color: colorTokens(theme, light, dark),
		fontFamily: fontFamilies(light),
		fontSize,
		typography: TYPOGRAPHY,
		radius,
		spacing: SPACING,
		shadow: shadowTokens(light, dark),
		motion: motionTokens(light),
		zIndex,
		breakpoint,
		layout,
	};
}

export const serializeDesignTokens = (tokens) => `${JSON.stringify(tokens, null, "\t")}\n`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const tokens = buildDesignTokens(readFileSync(GLOBALS_CSS, "utf8"));
	writeFileSync(TOKENS_JSON, serializeDesignTokens(tokens));
	console.log(`tokens.json: ${Object.keys(tokens.color).filter((k) => !k.startsWith("$")).length} colors`);
}
