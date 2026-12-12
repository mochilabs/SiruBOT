import type { Guild as PrismaGuild } from "@sirubot/prisma";
import { normalizeChatToolMode, normalizeEmbedFixSites, normalizeEmbedFixTranslateLang } from "@sirubot/utils/chatTools";
import {
	normalizeRepeatMode,
	normalizeSponsorBlockSegments,
	normalizeTextChannelMode,
	normalizeThemePreset,
	normalizeTtsAnnounceMode,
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
		textChannelId: guild.textChannelId,
		voiceChannelId: guild.voiceChannelId,
		textChannelInputPlay: guild.textChannelInputPlay,
		textChannelMode: normalizeTextChannelMode(guild.textChannelMode),
		textChannelDeleteInput: guild.textChannelDeleteInput,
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
		ttsAnnounceMode: normalizeTtsAnnounceMode(guild.ttsAnnounceMode),
		emojiEnlargeMode: normalizeChatToolMode(guild.emojiEnlargeMode),
		emojiEnlargeChannelIds: guild.emojiEnlargeChannelIds,
		quoteMode: normalizeChatToolMode(guild.quoteMode),
		quoteChannelIds: guild.quoteChannelIds,
		embedFixMode: normalizeChatToolMode(guild.embedFixMode),
		embedFixChannelIds: guild.embedFixChannelIds,
		embedFixSites: normalizeEmbedFixSites(guild.embedFixSites),
		embedFixSuppressOriginal: guild.embedFixSuppressOriginal,
		embedFixTranslateLang: normalizeEmbedFixTranslateLang(guild.embedFixTranslateLang),
		countingEnabled: guild.countingEnabled,
		countingChannelId: guild.countingChannelId,
		flightEnabled: guild.flightEnabled,
		themePreset: normalizeThemePreset(guild.themePreset),
		disabledModules: sanitizeDisabledModules(guild.disabledModules),
	};
}
