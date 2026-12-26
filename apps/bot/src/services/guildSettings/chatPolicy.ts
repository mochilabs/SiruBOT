import type { Prisma } from '@sirubot/prisma';
import {
	normalizeCustomCommandPrefix,
	normalizeEmbedFixSites,
	normalizeEmbedFixTranslateLang,
	type EmbedFixSite,
	type EmbedFixTranslateLang
} from '@sirubot/utils';
import {
	CHANNEL_TOGGLE_FEATURES,
	channelToggleColumns,
	channelToggleValue,
	readChannelToggle,
	setChannelToggleDefault,
	setChannelToggleValue,
	type ChannelToggle,
	type ChannelToggleFeature
} from '@sirubot/utils/guildSettingsContract';
import type { GuildSettingsStore } from './store.ts';
import type { ChatToolSettings } from './types.ts';

export async function getChannelToggle(store: GuildSettingsStore, guildId: string, feature: ChannelToggleFeature): Promise<ChannelToggle> {
	const guild = await store.getGuild(guildId);
	return readChannelToggle(guild, feature);
}

export async function getAiSettings(store: GuildSettingsStore, guildId: string): Promise<ChannelToggle> {
	return getChannelToggle(store, guildId, 'ai');
}

export async function getTtsSettings(store: GuildSettingsStore, guildId: string): Promise<ChannelToggle> {
	return getChannelToggle(store, guildId, 'tts');
}

/** Records only this channel's value. The server default and every other channel stay as they are. */
export async function setChannelFeatureEnabled(
	store: GuildSettingsStore,
	guildId: string,
	feature: ChannelToggleFeature,
	channelId: string,
	enabled: boolean
): Promise<ChannelToggle> {
	const next = setChannelToggleValue(await getChannelToggle(store, guildId, feature), channelId, enabled);
	const guild = await store.upsertData(guildId, channelToggleColumns(feature, next) as Prisma.GuildUpdateInput);
	return readChannelToggle(guild, feature);
}

/** Changes the server default; channel values equal to the new default are dropped. */
export async function setFeatureDefaultEnabled(
	store: GuildSettingsStore,
	guildId: string,
	feature: ChannelToggleFeature,
	enabled: boolean
): Promise<ChannelToggle> {
	const next = setChannelToggleDefault(await getChannelToggle(store, guildId, feature), enabled);
	const guild = await store.upsertData(guildId, channelToggleColumns(feature, next) as Prisma.GuildUpdateInput);
	return readChannelToggle(guild, feature);
}

/** Drops a deleted channel's value from every channel-scoped feature. Writes only when something changes. */
export async function removeChannelFromAllFeatures(store: GuildSettingsStore, guildId: string, channelId: string): Promise<void> {
	const guild = await store.getGuild(guildId);
	let data: Record<string, boolean | string[]> = {};
	for (const feature of CHANNEL_TOGGLE_FEATURES) {
		const toggle = readChannelToggle(guild, feature);
		if (channelToggleValue(toggle, channelId) === null) continue;
		data = { ...data, ...channelToggleColumns(feature, setChannelToggleValue(toggle, channelId, null)) };
	}
	if (Object.keys(data).length === 0) return;
	await store.upsertData(guildId, data as Prisma.GuildUpdateInput);
}

export async function getTtsJoinAnnounce(store: GuildSettingsStore, guildId: string): Promise<boolean> {
	const guild = await store.getGuild(guildId);
	return guild.ttsJoinAnnounce;
}

export async function getTtsLeaveAnnounce(store: GuildSettingsStore, guildId: string): Promise<boolean> {
	const guild = await store.getGuild(guildId);
	return guild.ttsLeaveAnnounce;
}

export async function setTtsLeaveAnnounce(store: GuildSettingsStore, guildId: string, enabled: boolean): Promise<boolean> {
	const guild = await store.upsertField(guildId, 'ttsLeaveAnnounce', enabled);
	return guild.ttsLeaveAnnounce;
}

export async function setTtsJoinAnnounce(store: GuildSettingsStore, guildId: string, enabled: boolean): Promise<boolean> {
	const guild = await store.upsertField(guildId, 'ttsJoinAnnounce', enabled);
	return guild.ttsJoinAnnounce;
}

export async function getTtsAutoJoin(store: GuildSettingsStore, guildId: string): Promise<boolean> {
	const guild = await store.getGuild(guildId);
	return guild.ttsAutoJoin;
}

export async function setTtsAutoJoin(store: GuildSettingsStore, guildId: string, enabled: boolean): Promise<boolean> {
	const guild = await store.upsertField(guildId, 'ttsAutoJoin', enabled);
	return guild.ttsAutoJoin;
}

export async function getCustomCommandPrefix(store: GuildSettingsStore, guildId: string): Promise<string> {
	const guild = await store.getGuild(guildId);
	return normalizeCustomCommandPrefix(guild.customCommandPrefix);
}

export async function getChatToolSettings(store: GuildSettingsStore, guildId: string): Promise<ChatToolSettings> {
	const guild = await store.getGuild(guildId);
	return {
		emojiEnlarge: readChannelToggle(guild, 'emojiEnlarge'),
		quote: readChannelToggle(guild, 'quote'),
		embedFix: readChannelToggle(guild, 'embedFix'),
		embedFixSites: normalizeEmbedFixSites(guild.embedFixSites),
		embedFixSuppressOriginal: guild.embedFixSuppressOriginal,
		embedFixTranslateLang: normalizeEmbedFixTranslateLang(guild.embedFixTranslateLang),
		countingEnabled: guild.countingEnabled,
		countingChannelId: guild.countingChannelId,
		flight: readChannelToggle(guild, 'flight')
	};
}

export async function setCountingChannel(
	store: GuildSettingsStore,
	guildId: string,
	channelId: string | null
): Promise<{ countingEnabled: boolean; countingChannelId: string | null }> {
	const data: Prisma.GuildUpdateInput = { countingChannelId: channelId, countingEnabled: channelId !== null };
	const guild = await store.upsertData(guildId, data);
	return { countingEnabled: guild.countingEnabled, countingChannelId: guild.countingChannelId };
}

export async function setCountingEnabled(store: GuildSettingsStore, guildId: string, enabled: boolean): Promise<boolean> {
	const guild = await store.upsertField(guildId, 'countingEnabled', enabled);
	return guild.countingEnabled;
}

export async function setEmbedFixSites(store: GuildSettingsStore, guildId: string, sites: readonly string[]): Promise<EmbedFixSite[]> {
	const normalized = normalizeEmbedFixSites(sites);
	const guild = await store.upsertField(guildId, 'embedFixSites', normalized);
	return normalizeEmbedFixSites(guild.embedFixSites);
}

export async function setEmbedFixSuppressOriginal(store: GuildSettingsStore, guildId: string, suppress: boolean): Promise<boolean> {
	const guild = await store.upsertField(guildId, 'embedFixSuppressOriginal', suppress);
	return guild.embedFixSuppressOriginal;
}

export async function setEmbedFixTranslateLang(
	store: GuildSettingsStore,
	guildId: string,
	lang: string | null | undefined
): Promise<EmbedFixTranslateLang> {
	const normalized = normalizeEmbedFixTranslateLang(lang);
	const guild = await store.upsertField(guildId, 'embedFixTranslateLang', normalized);
	return normalizeEmbedFixTranslateLang(guild.embedFixTranslateLang);
}
