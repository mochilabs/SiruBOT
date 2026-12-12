import { ArrowUpRight, Plus, RefreshCw, RotateCcw } from "lucide-react";

import { cn } from "@/lib/utils";

// 링크에 `group/cta`를 붙이면 링크에 마우스를 올리거나 포커스할 때 아이콘이 움직여요.
const motion = "transition-transform duration-base ease-standard motion-reduce:transition-none";

export function InviteCtaIcon({ size = 18 }: { size?: number }) {
	return (
		<Plus
			size={size}
			strokeWidth={2.5}
			aria-hidden
			style={{ width: size, height: size }}
			className={cn(motion, "shrink-0 group-hover/cta:rotate-90 group-hover/cta:scale-110 group-focus-visible/cta:rotate-90")}
		/>
	);
}

export function ArrowCtaIcon({ size = 18 }: { size?: number }) {
	const arrow = cn(motion, "absolute inset-0 size-full");
	return (
		<span aria-hidden className="relative inline-block shrink-0 overflow-hidden" style={{ width: size, height: size }}>
			<ArrowUpRight size={size} className={cn(arrow, "group-hover/cta:translate-x-full group-hover/cta:-translate-y-full group-focus-visible/cta:translate-x-full group-focus-visible/cta:-translate-y-full")} />
			<ArrowUpRight
				size={size}
				className={cn(arrow, "-translate-x-full translate-y-full group-hover/cta:translate-0 group-focus-visible/cta:translate-0")}
			/>
		</span>
	);
}

export function RetryCtaIcon({ direction = "cw", size = 20 }: { direction?: "cw" | "ccw"; size?: number }) {
	const Icon = direction === "cw" ? RefreshCw : RotateCcw;
	return (
		<Icon
			aria-hidden
			style={{ width: size, height: size }}
			className={cn(
				motion,
				"shrink-0",
				direction === "cw" ? "group-hover/cta:rotate-180 group-focus-visible/cta:rotate-180" : "group-hover/cta:-rotate-180 group-focus-visible/cta:-rotate-180",
			)}
		/>
	);
}
