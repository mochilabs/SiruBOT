const MIN_GAP_MS = 24;

const PULSES = {
	tick: 6,
	detent: 14,
	limit: [12, 28, 12],
} as const;

export type HapticKind = keyof typeof PULSES;

let lastAt = 0;

function canVibrate(): boolean {
	return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

export function haptic(kind: HapticKind): void {
	if (!canVibrate()) return;
	const now = performance.now();
	if (now - lastAt < MIN_GAP_MS) return;
	lastAt = now;
	const pulse = PULSES[kind];
	navigator.vibrate(typeof pulse === "number" ? pulse : [...pulse]);
}
