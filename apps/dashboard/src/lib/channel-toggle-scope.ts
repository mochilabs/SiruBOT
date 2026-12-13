import { type ChannelToggle, isChannelToggleActiveAnywhere } from "@sirubot/utils/guildSettingsContract";

/**
 * Interim bridge between the stored model (server default + channels explicitly on / off) and the
 * current feature screens (on/off switch + "all / specific channels" scope + channel picker).
 * The channel settings redesign replaces these screens; until then this keeps them working.
 */
export type ChannelScope = "all" | "channels";

const OFF: ChannelToggle = { enabled: false, enabledChannelIds: [], disabledChannelIds: [] };

export interface ChannelScopeView {
	/** The feature runs in at least one channel. */
	active: boolean;
	scope: ChannelScope;
	/** Channels picked in the "channels" scope: explicitly on, or only remembered while the feature is off. */
	channelIds: string[];
	/** Channels explicitly off while the default is on (set from Discord or the AI tool). */
	excludedCount: number;
}

export function channelScopeView(toggle: ChannelToggle, preferred: ChannelScope | null, rememberedIds: string[] = []): ChannelScopeView {
	const active = isChannelToggleActiveAnywhere(toggle);
	const scope: ChannelScope = active ? (toggle.enabled ? "all" : "channels") : (preferred ?? "all");
	return {
		active,
		scope,
		channelIds: active ? toggle.enabledChannelIds : rememberedIds,
		excludedCount: toggle.enabled ? toggle.disabledChannelIds.length : 0,
	};
}

/** The switch: off clears every channel value; on follows the chosen scope. */
export function toggleForSwitch(toggle: ChannelToggle, next: boolean, scope: ChannelScope, rememberedIds: string[]): ChannelToggle {
	if (!next) return OFF;
	if (scope === "channels" && rememberedIds.length > 0) return { enabled: false, enabledChannelIds: rememberedIds, disabledChannelIds: [] };
	return { enabled: true, enabledChannelIds: [], disabledChannelIds: toggle.disabledChannelIds };
}

/** Changing the scope while the feature is on. Channels turned off from Discord stay off under "all". */
export function toggleForScope(toggle: ChannelToggle, scope: ChannelScope, rememberedIds: string[]): ChannelToggle {
	if (scope === "all") return { enabled: true, enabledChannelIds: [], disabledChannelIds: toggle.disabledChannelIds };
	return { enabled: false, enabledChannelIds: rememberedIds, disabledChannelIds: [] };
}

/** Picking channels in the "channels" scope while the feature is on: only those channels are on. */
export function toggleForChannels(channelIds: string[]): ChannelToggle {
	return { enabled: false, enabledChannelIds: channelIds, disabledChannelIds: [] };
}
