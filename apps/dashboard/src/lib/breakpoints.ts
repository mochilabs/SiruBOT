export const BREAKPOINTS = {
	sm: 640,
	md: 768,
	expanded: 840,
	lg: 1024,
	large: 1200,
	xlarge: 1600,
} as const;

export const WINDOW_CLASS_MIN = {
	medium: 600,
	expanded: 840,
	large: 1200,
	xlarge: 1600,
} as const;

export type Breakpoint = keyof typeof BREAKPOINTS;

export function minWidth(bp: Breakpoint): string {
	return `(min-width: ${BREAKPOINTS[bp]}px)`;
}

export function maxWidth(bp: Breakpoint): string {
	return `(max-width: ${BREAKPOINTS[bp] - 1}px)`;
}
