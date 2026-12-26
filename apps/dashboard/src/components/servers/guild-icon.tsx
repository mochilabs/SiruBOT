import Image from "next/image";

import { discordGuildIconUrl } from "@/lib/discord-cdn";
import { cn } from "@/lib/utils";

import type { EnrichedGuild } from "./guild-card.types";

interface GuildIconProps {
	guild: Pick<EnrichedGuild, "id" | "name" | "icon">;
	className?: string;
}

export function GuildIcon({ guild, className }: GuildIconProps) {
	const iconUrl = guild.icon ? discordGuildIconUrl(guild.id, guild.icon) : null;
	if (iconUrl) {
		return <Image src={iconUrl} alt="" width={56} height={56} className={cn("shrink-0 rounded-guild object-cover", className)} />;
	}
	return (
		<div className={cn("flex shrink-0 items-center justify-center rounded-guild bg-surface-2 font-semibold text-foreground", className)}>
			{guild.name.charAt(0)}
		</div>
	);
}
