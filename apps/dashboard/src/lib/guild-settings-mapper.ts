import type { Guild as PrismaGuild } from "@sirubot/prisma";
import { normalizeEmbedFixSites, normalizeEmbedFixTranslateLang } from "@sirubot/utils/chatTools";
import {
	channelToggleColumns,
	normalizePanelInputMode,
	normalizeRepeatMode,
	normalizeSponsorBlockSegments,
	normalizeThemePreset,
	normalizeTtsAnnounceMode,
	readChannelToggle,
} from "@sirubot/utils/guildSettingsContract";
import { sanitizeDisabledModules } from "@sirubot/utils/modules";

import { GUILD_SETTINGS_DEFAULTS } from "@/lib/guild-settings-defaults";
import type { GuildSettings } from "@/types/settings";

export function normalizeGuildSettings(guild: PrismaGuild | null): GuildSettings {
	if (!guild) {
		return GUILD_SETTINGS_DEFAULTS;
	}
	return {
		volume: guild.volume,
		ttsVolume: guild.ttsVolume,
		ttsDuckLevel: guild.ttsDuckLevel,
		repeat: normalizeRepeatMode(guild.repeat),
		related: guild.related,
		enableController: guild.enableController,
		sponsorBlockSegments: normalizeSponsorBlockSegments(guild.sponsorBlockSegments),
		djRoleId: guild.djRoleId,
		panelChannelId: guild.panelChannelId,
		voiceChannelId: guild.voiceChannelId,
		panelInputMode: normalizePanelInputMode(guild.panelInputMode),
		panelLyrics: guild.panelLyrics,
		jtcEnabled: guild.jtcEnabled,
		jtcCategoryId: guild.jtcCategoryId,
		jtcMarkerChannelId: guild.jtcMarkerChannelId,
		jtcTemplate: guild.jtcTemplate,
		jtcUserLimit: guild.jtcUserLimit,
		silenceSkip: guild.silenceSkip,
		crossfadeEnabled: guild.crossfadeEnabled,
		automixEnabled: guild.automixEnabled,
		crossfadeMs: guild.crossfadeMs,
		normalizationEnabled: guild.normalizationEnabled,
		fairQueueEnabled: guild.fairQueueEnabled,
		ttsAnnounceMode: normalizeTtsAnnounceMode(guild.ttsAnnounceMode),
		...channelToggleColumns("emojiEnlarge", readChannelToggle(guild, "emojiEnlarge")),
		...channelToggleColumns("quote", readChannelToggle(guild, "quote")),
		...channelToggleColumns("embedFix", readChannelToggle(guild, "embedFix")),
		...channelToggleColumns("musicCommands", readChannelToggle(guild, "musicCommands")),
		...channelToggleColumns("commands", readChannelToggle(guild, "commands")),
		embedFixSites: normalizeEmbedFixSites(guild.embedFixSites),
		embedFixSuppressOriginal: guild.embedFixSuppressOriginal,
		embedFixTranslateLang: normalizeEmbedFixTranslateLang(guild.embedFixTranslateLang),
		countingEnabled: guild.countingEnabled,
		countingChannelId: guild.countingChannelId,
		...channelToggleColumns("flight", readChannelToggle(guild, "flight")),
		themePreset: normalizeThemePreset(guild.themePreset),
		disabledModules: sanitizeDisabledModules(guild.disabledModules),
	};
}
