import { Heart, Music } from "lucide-react";

import { SafeArtwork } from "@/components/ui/safe-artwork";
import { cn } from "@/lib/utils";

/** 유튜브의 4:3 섬네일은 위아래에 검은 띠가 있어서 그만큼 키워 잘라요. */
const LETTERBOXED = /\/(?:hq|sd|mq)?(?:default|[0-3])\.jpg/i;

export function PlaylistCover({ covers = [], favorites = false, className }: { covers?: readonly string[]; favorites?: boolean; className?: string }) {
	const Icon = favorites ? Heart : Music;
	const blank = (
		<span className="flex size-full items-center justify-center bg-surface-3 text-muted-foreground">
			<Icon className="size-2/5" />
		</span>
	);
	return (
		<span aria-hidden className={cn("grid shrink-0 overflow-hidden rounded-control", covers.length === 4 && "grid-cols-2 grid-rows-2", className)}>
			{covers.length === 0
				? blank
				: covers.map((url) => (
						<span key={url} className="min-h-0 min-w-0 overflow-hidden">
							<SafeArtwork src={url} alt="" loading="lazy" className={cn("size-full", /ytimg\.com|youtube\.com/.test(url) && LETTERBOXED.test(url) && "scale-[1.42]")} fallback={blank} />
						</span>
					))}
		</span>
	);
}
