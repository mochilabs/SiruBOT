export type { ChannelToggle } from "@sirubot/utils/guildSettingsContract";

/** 단일 소스: @/lib/schemas의 guildSettingsSchema */
export type { GuildSettings } from "@/lib/schemas";

/** AI chat: server default plus channels explicitly turned on / off. */
export interface AiPolicy {
	enabled: boolean;
	enabledChannelIds: string[];
	disabledChannelIds: string[];
	historyCount: number;
}
