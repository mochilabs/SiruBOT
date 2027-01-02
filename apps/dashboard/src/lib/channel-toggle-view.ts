import {
	type ChannelToggle,
	channelToggleValue,
	resolveChannelToggle,
	setChannelToggleDefault,
	setChannelToggleValue,
} from "@sirubot/utils/guildSettingsContract";

import { sortChannelsForDisplay } from "@/lib/channel-order";
import { ChannelTypeValue, type DiscordChannelSummary } from "@/types/discord";

/** Channel types a channel-scoped chat feature runs in. */
const TOGGLE_CHANNEL_TYPES = new Set<number>([ChannelTypeValue.GuildText, ChannelTypeValue.GuildAnnouncement]);

export interface ToggleChannel {
	id: string;
	name: string;
	/** Category id, or null for channels outside a category. */
	categoryId: string | null;
}

export interface ToggleChannelGroup {
	/** Category id, or "none" for channels outside a category. */
	key: string;
	name: string;
	channels: ToggleChannel[];
}

export const NO_CATEGORY_NAME = "카테고리 없음";
const NO_CATEGORY_KEY = "none";

/** Text channels in Discord order, with category names. */
export function toggleChannels(channels: readonly DiscordChannelSummary[]): { channels: ToggleChannel[]; categories: Map<string, string> } {
	const sorted = sortChannelsForDisplay(channels);
	const categories = new Map(sorted.filter((channel) => channel.type === ChannelTypeValue.GuildCategory).map((channel) => [channel.id, channel.name]));
	const list = sorted
		.filter((channel) => TOGGLE_CHANNEL_TYPES.has(channel.type))
		.map((channel) => ({ id: channel.id, name: channel.name, categoryId: channel.parentId && categories.has(channel.parentId) ? channel.parentId : null }));
	return { channels: list, categories };
}

/** Groups channels by category, keeping the given (Discord) order. */
export function groupByCategory(channels: readonly ToggleChannel[], categories: ReadonlyMap<string, string>): ToggleChannelGroup[] {
	const groups = new Map<string, ToggleChannelGroup>();
	for (const channel of channels) {
		const key = channel.categoryId ?? NO_CATEGORY_KEY;
		let group = groups.get(key);
		if (!group) {
			group = { key, name: channel.categoryId ? (categories.get(channel.categoryId) ?? NO_CATEGORY_NAME) : NO_CATEGORY_NAME, channels: [] };
			groups.set(key, group);
		}
		group.channels.push(channel);
	}
	return [...groups.values()];
}

/** Channels whose own value differs from the server default: off ones when the default is on, on ones when it is off. */
export function exceptionIds(toggle: ChannelToggle): string[] {
	return toggle.enabled ? toggle.disabledChannelIds : toggle.enabledChannelIds;
}

export interface ChannelToggleCounts {
	/** Text channels the server has now. */
	total: number;
	on: number;
	off: number;
	/** Channels without their own value: they follow the default. */
	following: number;
}

export function countChannelToggle(toggle: ChannelToggle, channels: readonly ToggleChannel[]): ChannelToggleCounts {
	let on = 0;
	let following = 0;
	const own = new Set([...toggle.enabledChannelIds, ...toggle.disabledChannelIds]);
	for (const channel of channels) {
		if (resolveChannelToggle(toggle, channel.id)) on += 1;
		if (!own.has(channel.id)) following += 1;
	}
	return { total: channels.length, on, off: channels.length - on, following };
}

export interface DefaultFlipImpact {
	/** Channels that follow the default now, so they switch along with it. */
	switching: number | null;
	/** Values of existing channels that equal the new default and get dropped. */
	cleared: number;
	/** Values of deleted channels that get dropped too (0 while the channel list is unknown). */
	clearedGone: number;
	/** Values of existing channels that keep the feature on (or off) against the new default. */
	kept: number;
}

/** What flipping the default to `next` does. Before the channel list loads every stored value counts as existing. */
export function defaultFlipImpact(toggle: ChannelToggle, next: boolean, channels: readonly ToggleChannel[] | null): DefaultFlipImpact {
	const after = setChannelToggleDefault(toggle, next);
	const known = channels ? new Set(channels.map((channel) => channel.id)) : null;
	const exists = (id: string) => !known || known.has(id);
	const remaining = new Set([...after.enabledChannelIds, ...after.disabledChannelIds]);
	const dropped = [...toggle.enabledChannelIds, ...toggle.disabledChannelIds].filter((id) => !remaining.has(id));
	const cleared = dropped.filter(exists).length;
	return {
		switching: channels ? countChannelToggle(toggle, channels).following : null,
		cleared,
		clearedGone: dropped.length - cleared,
		kept: exceptionIds(after).filter(exists).length,
	};
}

export const onOffLabel = (enabled: boolean) => (enabled ? "켜짐" : "꺼짐");

/**
 * Header state next to the switch: "기본값 · 꺼짐 · 3개 채널에서 켜짐".
 * Once the channel list is known, values for channels the server no longer has are not counted.
 */
export function defaultStateText(toggle: ChannelToggle, channels: readonly ToggleChannel[] | null = null): string {
	const base = `기본값 · ${onOffLabel(toggle.enabled)}`;
	const known = channels ? new Set(channels.map((channel) => channel.id)) : null;
	const exceptions = exceptionIds(toggle).filter((id) => !known || known.has(id)).length;
	return exceptions > 0 ? `${base} · ${exceptions}개 채널에서 ${onOffLabel(!toggle.enabled)}` : base;
}

/** "활성 채널 70 / 73" */
export function countsSentence(counts: ChannelToggleCounts): string {
	if (counts.total === 0) return "텍스트 채널이 아직 없어요.";
	return `활성 채널 ${counts.on} / ${counts.total}`;
}

export function matchesChannelQuery(channel: ToggleChannel, categoryName: string, query: string): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return channel.name.toLowerCase().includes(needle) || categoryName.toLowerCase().includes(needle) || channel.id === needle;
}

/** Whether this channel's own value differs from the default (an exception). */
export function isException(toggle: ChannelToggle, channelId: string): boolean {
	const own = channelToggleValue(toggle, channelId);
	return own !== null && own !== toggle.enabled;
}

/** The value a channel switch writes: landing on the default clears the channel's own value. */
export function channelSwitchValue(toggle: ChannelToggle, next: boolean): boolean | null {
	return next === toggle.enabled ? null : next;
}

/** Sets several channels at once: true/false switches each one, null returns each to the default. */
export function setChannelsValue(toggle: ChannelToggle, channelIds: readonly string[], next: boolean | null): ChannelToggle {
	return channelIds.reduce((current, channelId) => setChannelToggleValue(current, channelId, next === null ? null : channelSwitchValue(current, next)), toggle);
}

/** Gives these channels the values they had in `previous`; everything else stays as it is now. */
export function restoreChannelsValue(current: ChannelToggle, previous: ChannelToggle, channelIds: readonly string[]): ChannelToggle {
	return channelIds.reduce((toggle, channelId) => setChannelToggleValue(toggle, channelId, channelToggleValue(previous, channelId)), current);
}

export interface SelectionCounts {
	on: number;
	off: number;
	/** Channels whose own value differs from the default. */
	exceptions: number;
}

export function countSelection(toggle: ChannelToggle, channelIds: readonly string[]): SelectionCounts {
	const on = channelIds.filter((channelId) => resolveChannelToggle(toggle, channelId)).length;
	return { on, off: channelIds.length - on, exceptions: channelIds.filter((channelId) => isException(toggle, channelId)).length };
}
