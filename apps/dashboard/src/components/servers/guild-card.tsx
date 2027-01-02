import Link from "next/link";
import { Play, Settings2 } from "lucide-react";

import { NavPendingReporter } from "@/components/navbar/nav-pending";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type { GuildCardProps } from "./guild-card.types";
import { GuildIcon } from "./guild-icon";

export const SOFT_PRIMARY_LINK_CLASS = "bg-accent text-accent-foreground hover:bg-primary-control hover:text-primary-control-text";

export const SERVERS_GRID_CLASS = "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4";

const ACTION_CLASS =
	"gap-2 whitespace-nowrap pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-sm:w-11 max-sm:px-0 sm:flex-1";
// The main action keeps a short text label on mobile; an unlabeled settings icon read as ambiguous next to the play icon.
const PRIMARY_ACTION_CLASS = "gap-1.5 whitespace-nowrap pointer-coarse:min-h-11 max-sm:px-3 sm:flex-1 sm:gap-2";

export function GuildCard({ guild }: GuildCardProps) {
	return (
		<Card padding="none" className="flex-row items-center gap-3 p-4 sm:flex-col sm:items-stretch sm:gap-4 sm:p-5">
			<div className="flex min-w-0 flex-1 items-center gap-3 sm:flex-none">
				<GuildIcon guild={guild} className="h-10 w-10 text-base sm:h-12 sm:w-12 sm:text-lg" />
				<h3 className="min-w-0 flex-1 truncate text-base font-semibold text-foreground">{guild.name}</h3>
			</div>

			<div className="flex shrink-0 items-center gap-2">
				{guild.isManageable ? (
					<>
						<Link
							href={`/servers/${guild.id}`}
							aria-label={`${guild.name} 관리하기`}
							className={cn(buttonVariants({ variant: "primary", size: "md" }), SOFT_PRIMARY_LINK_CLASS, PRIMARY_ACTION_CLASS)}
						>
							<Settings2 size={16} aria-hidden />
							<span className="sm:hidden">관리</span>
							<span className="max-sm:hidden">관리하기</span>
							<NavPendingReporter href={`/servers/${guild.id}`} />
						</Link>
						<Link
							href={`/player/${guild.id}`}
							aria-label={`${guild.name} 컨트롤러`}
							className={cn(buttonVariants({ variant: "ghost", size: "md" }), ACTION_CLASS)}
						>
							<Play size={16} aria-hidden />
							<span className="max-sm:sr-only">컨트롤러</span>
							<NavPendingReporter href={`/player/${guild.id}`} />
						</Link>
					</>
				) : (
					<Link
						href={`/player/${guild.id}`}
						aria-label={`${guild.name} 음악 컨트롤러`}
						className={cn(buttonVariants({ variant: "primary", size: "md" }), SOFT_PRIMARY_LINK_CLASS, PRIMARY_ACTION_CLASS)}
					>
						<Play size={16} aria-hidden />
						<span className="sm:hidden">컨트롤러</span>
						<span className="max-sm:hidden">음악 컨트롤러</span>
						<NavPendingReporter href={`/player/${guild.id}`} />
					</Link>
				)}
			</div>
		</Card>
	);
}
