import { cn } from "@/lib/utils";

// 히어로와 기능 미리보기가 같이 쓰는 알약 모양 전환 버튼이에요.
export const PILL_SWITCH_GROUP = "flex w-fit gap-1 rounded-full bg-surface-1 p-1 shadow-lg ring-1 ring-border-subtle";

export function pillSwitchItem(selected: boolean, selectedBg = "bg-foreground/15") {
	return cn(
		"relative inline-flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-full px-3 py-1.5 text-xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
		selected ? cn(selectedBg, "text-foreground") : "text-muted-foreground hover:text-foreground",
	);
}
