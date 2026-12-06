// Mirrors the dashboard dark theme (globals.css `.dark`); cards render at 2x so radii and spacing are doubled.
export const T = {
	background: '#121113',
	surface1: '#1a191b',
	surface2: '#232225',
	surface3: '#2b292d',
	foreground: '#eeeef0',
	mutedForeground: '#b5b2bc',
	primaryText: '#fb9db0',
	brand: '#f98aa0',
	brandForeground: '#2a0b16',
	border: '#3c393f',
	destructive: '#ff977d'
} as const;

export const RADIUS = { card: 40, control: 24, controlInner: 16 } as const;

/** 400 is the variable original; 600/900 are subsets. Titles use bold, matching the dashboard. */
export const W = { regular: 400, semibold: 600, bold: 700, black: 900 } as const;

function hueOf(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
	const max = Math.max(r, g, b);
	const d = max - Math.min(r, g, b);
	if (d === 0) return 0;
	const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return Math.round((h * 60 + 360) % 360);
}

function hsl(h: number, s: number, l: number): string {
	const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
	const f = (n: number) => {
		const k = (n + h / 30) % 12;
		const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(c * 255)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${f(0)}${f(8)}${f(4)}`;
}

export type CardTokens = { [K in keyof typeof T]: string };

export function themedTokens(accentHex: string, defaultAccentHex: string): CardTokens {
	if (accentHex.toLowerCase() === defaultAccentHex.toLowerCase()) return T;
	const h = hueOf(accentHex);
	return {
		background: hsl(h, 6, 7),
		surface1: hsl(h, 5, 10),
		surface2: hsl(h, 5, 14),
		surface3: hsl(h, 5, 17),
		foreground: hsl(h, 12, 94),
		mutedForeground: hsl(h, 6, 72),
		primaryText: hsl(h, 90, 80),
		brand: accentHex,
		brandForeground: hsl(h, 60, 10),
		border: hsl(h, 5, 24),
		destructive: T.destructive
	};
}
