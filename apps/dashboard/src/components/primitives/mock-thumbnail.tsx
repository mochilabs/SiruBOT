import { Music4 } from "lucide-react";

import { cn } from "@/lib/utils";

export function MockThumbnail({ className }: { className: string }) {
	return (
		<div className={cn("flex flex-col items-center justify-center bg-surface-2 relative", className)}>
			<Music4 className="h-1/3 w-1/3 text-primary-text relative z-10" aria-hidden />
			<span className="absolute bottom-1 right-1 text-3xs font-bold text-primary-text tracking-[-0.02em] select-none z-10">
				이미지 없음
			</span>
		</div>
	);
}
