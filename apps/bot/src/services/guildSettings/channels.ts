import { normalizePanelInputMode } from '@sirubot/utils/guildSettingsContract';
import type { GuildSettingsStore } from './store.ts';
import type { PanelInputMode } from './types.ts';

export async function setDefaultVoiceChannel(store: GuildSettingsStore, guildId: string, voiceChannelId: string | null) {
	const guild = await store.upsertField(guildId, 'voiceChannelId', voiceChannelId);
	return guild.voiceChannelId;
}

/** The pinned music panel channel: messages there play, input is deleted, and the panel stays last. */
export async function getPanelChannel(store: GuildSettingsStore, guildId: string): Promise<string | null> {
	const guild = await store.getGuild(guildId);
	return guild.panelChannelId;
}

export async function setPanelChannel(store: GuildSettingsStore, guildId: string, channelId: string | null) {
	const guild = await store.upsertField(guildId, 'panelChannelId', channelId);
	return guild.panelChannelId;
}

export async function getPanelMessage(store: GuildSettingsStore, guildId: string): Promise<string | null> {
	const guild = await store.getGuild(guildId);
	return guild.panelMessageId ?? null;
}

export async function setPanelMessage(store: GuildSettingsStore, guildId: string, messageId: string | null) {
	const guild = await store.upsertField(guildId, 'panelMessageId', messageId);
	return guild.panelMessageId ?? null;
}

export async function getPanelInputMode(store: GuildSettingsStore, guildId: string): Promise<PanelInputMode> {
	const guild = await store.getGuild(guildId);
	return normalizePanelInputMode(guild.panelInputMode);
}

export async function setPanelInputMode(store: GuildSettingsStore, guildId: string, mode: PanelInputMode) {
	const guild = await store.upsertField(guildId, 'panelInputMode', mode);
	return guild.panelInputMode as PanelInputMode;
}
