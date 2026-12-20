import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

import type { InviteRowProps } from "./guild-card.types";
import { GuildIcon } from "./guild-icon";

export function InviteRow({ guild, inviteUrl }: InviteRowProps) {
	return (
		<li className="flex items-center gap-3 rounded-row px-3 py-2.5 transition-colors duration-fast hover:bg-surface-2">
			<GuildIcon guild={guild} className="h-8 w-8 text-sm" />
			<span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{guild.name}</span>
			{inviteUrl ? (
				<a
					href={inviteUrl}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={`${guild.name}에 시루봇 초대`}
					className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5 pointer-coarse:min-h-11")}
				>
					초대
					<ExternalLink
						size={14}
						aria-hidden
						className="transition-transform duration-fast ease-standard group-hover/button:translate-x-0.5 group-hover/button:-translate-y-0.5 motion-reduce:transition-none"
					/>
				</a>
			) : (
				<Button disabled variant="ghost" size="sm" title="초대 링크가 없어요" className="pointer-coarse:min-h-11">
					초대
				</Button>
			)}
		</li>
	);
}
