import type { CSSProperties } from "react";

type StyleProp<S> = CSSProperties | ((state: S) => CSSProperties | undefined) | undefined;

/** Merges `base` under a caller's `style`, which base-ui lets be a plain object or a function of state. */
export function mergeStyle<S>(base: CSSProperties | undefined, style: StyleProp<S>): StyleProp<S> {
	if (!base) return style;
	if (typeof style === "function") return (state: S) => ({ ...base, ...style(state) });
	return { ...base, ...style };
}
