import { cn } from "@/lib/utils";

export function StepDots({ current, total }: { current: number; total: number }) {
	return (
		<div role="img" aria-label={`${total}단계 중 ${current + 1}단계`} className="flex items-center justify-center gap-2">
			{Array.from({ length: total }, (_, index) => (
				<span
					key={index}
					aria-hidden
					className={cn("h-2 rounded-full transition-control duration-fast", index === current ? "w-6 bg-primary" : index < current ? "w-2 bg-primary/50" : "w-2 bg-border-strong")}
				/>
			))}
		</div>
	);
}
