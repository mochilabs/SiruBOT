import { normalizeEmbedFixSites } from "@sirubot/utils/chatTools";
import {
	type ChannelToggleColumns,
	type ChannelToggleFeature,
	defaultChannelToggle,
	normalizeRepeatMode,
	normalizeThemePreset,
	readChannelToggle,
} from "@sirubot/utils/guildSettingsContract";
import { DEFAULT_GREETINGS, type GreetingConfig, validateGreetingConfig } from "@sirubot/utils/memberGreeting";
import { sanitizeDisabledModules } from "@sirubot/utils/modules";
import { STARBOARD_SETTINGS_DEFAULTS } from "@sirubot/utils/starboard";
import { TICKET_CONFIG_DEFAULTS } from "@sirubot/utils/ticket";

import { getBirthdaySettings } from "@/lib/birthday-celebration";
import { forwardDataApiGet } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { listScheduledMessages } from "@/lib/scheduled-messages";
import { GUILD_SETTINGS_DEFAULTS } from "@/lib/schemas";
import type { SocialSubscriptionsResponse } from "@/types/social";

import { type ServerSummary, serverSummarySchema } from "./server-summary-schema";

export { type ServerSummary, serverSummarySchema };

const SOCIAL_TIMEOUT_MS = 3_000;
const SNOWFLAKE_RE = /^\d{17,20}$/;

type Settled<T> = { ok: true; value: T } | { ok: false };

function settle<T>(result: PromiseSettledResult<T>, guildId: string, source: string): Settled<T> {
	if (result.status === "fulfilled") return { ok: true, value: result.value };
	console.warn(`[server-summary] Failed to load ${source} (guild ${guildId})`);
	return { ok: false };
}

function chatScopeSummary<F extends ChannelToggleFeature>(guild: ChannelToggleColumns<F> | null | undefined, feature: F) {
	const toggle = guild ? readChannelToggle(guild, feature) : defaultChannelToggle(feature);
	return {
		enabled: toggle.enabled,
		enabledChannelCount: toggle.enabledChannelIds.length,
		disabledChannelCount: toggle.disabledChannelIds.length,
	};
}

function snowflakeOrNull(value: string | null | undefined): string | null {
	return value && SNOWFLAKE_RE.test(value) ? value : null;
}

function summarizeGreeting(raw: unknown, fallback: GreetingConfig) {
	const config = (raw !== null && raw !== undefined ? validateGreetingConfig(raw) : null) ?? fallback;
	return {
		enabled: config.enabled,
		channelId: snowflakeOrNull(config.channelId),
		useImage: config.useImage,
	};
}

async function readSocialSummary(guildId: string): Promise<{ total: number; needsAttention: number }> {
	const result = await forwardDataApiGet<SocialSubscriptionsResponse>(
		`/v1/guilds/${guildId}/social/subscriptions`,
		{ timeoutMs: SOCIAL_TIMEOUT_MS },
	);
	if (!result.ok || !Array.isArray(result.data?.subscriptions)) {
		throw new Error(result.ok ? "invalid social payload" : `social ${result.status}`);
	}
	const subscriptions = result.data.subscriptions;
	const needsAttention = subscriptions.filter((sub) => sub.status !== "active").length;
	return { total: subscriptions.length, needsAttention };
}

export async function buildServerSummary(guildId: string): Promise<ServerSummary> {
	const [
		guildRaw,
		ticketConfigRaw,
		openTicketsRaw,
		starboardRaw,
		securityRaw,
		birthdayRaw,
		rolePanelsRaw,
		customCommandsRaw,
		assetsRaw,
		scheduledMessagesRaw,
		giveawaysRaw,
		socialRaw,
	] = await Promise.allSettled([
		db.guild.findUnique({
			where: { id: guildId },
			select: {
				disabledModules: true,
				panelChannelId: true,
				voiceChannelId: true,
				djRoleId: true,
				themePreset: true,
				volume: true,
				repeat: true,
				related: true,
				welcome: true,
				goodbye: true,
				jtcEnabled: true,
				jtcMarkerChannelId: true,
				countingEnabled: true,
				countingChannelId: true,
				aiEnabled: true,
				aiEnabledChannelIds: true,
				aiDisabledChannelIds: true,
				emojiEnlargeEnabled: true,
				emojiEnlargeEnabledChannelIds: true,
				emojiEnlargeDisabledChannelIds: true,
				quoteEnabled: true,
				quoteEnabledChannelIds: true,
				quoteDisabledChannelIds: true,
				embedFixEnabled: true,
				embedFixEnabledChannelIds: true,
				embedFixDisabledChannelIds: true,
				embedFixSites: true,
				musicCommandsEnabled: true,
				musicCommandsEnabledChannelIds: true,
				musicCommandsDisabledChannelIds: true,
				commandsEnabled: true,
				commandsEnabledChannelIds: true,
				commandsDisabledChannelIds: true,
				flightEnabled: true,
				flightEnabledChannelIds: true,
				flightDisabledChannelIds: true,
			},
		}),
		db.ticketConfig.findUnique({
			where: { guildId },
			select: { enabled: true, panelChannelId: true, panelMessageId: true },
		}),
		db.ticket.count({ where: { guildId, status: "open" } }),
		db.starboardSettings.findUnique({
			where: { guildId },
			select: { channelId: true, emoji: true, threshold: true },
		}),
		db.securitySettings.findUnique({
			where: { guildId },
			select: { spamLevel: true, inviteFilter: true, trapChannelId: true, gateChannelId: true },
		}),
		getBirthdaySettings(guildId),
		db.rolePanel.count({ where: { guildId } }),
		db.customCommand.count({ where: { guildId } }),
		db.guildAsset.count({ where: { guildId } }),
		listScheduledMessages(guildId),
		db.giveaway.count({ where: { guildId, status: "running" } }),
		readSocialSummary(guildId),
	]);

	const guildRes = settle(guildRaw, guildId, "guild");
	const ticketConfigRes = settle(ticketConfigRaw, guildId, "ticketConfig");
	const openTicketsRes = settle(openTicketsRaw, guildId, "openTickets");
	const starboardRes = settle(starboardRaw, guildId, "starboard");
	const securityRes = settle(securityRaw, guildId, "security");
	const birthdayRes = settle(birthdayRaw, guildId, "birthday");
	const rolePanelsRes = settle(rolePanelsRaw, guildId, "rolePanels");
	const customCommandsRes = settle(customCommandsRaw, guildId, "customCommands");
	const assetsRes = settle(assetsRaw, guildId, "assets");
	const scheduledMessagesRes = settle(scheduledMessagesRaw, guildId, "scheduledMessages");
	const giveawaysRes = settle(giveawaysRaw, guildId, "giveaways");
	const socialRes = settle(socialRaw, guildId, "social");

	const guild = guildRes.ok ? guildRes.value : undefined;
	const hasGuild = guildRes.ok;

	const disabledModules = hasGuild
		? guild
			? sanitizeDisabledModules(guild.disabledModules)
			: [...GUILD_SETTINGS_DEFAULTS.disabledModules]
		: [];

	const ticket =
		ticketConfigRes.ok && openTicketsRes.ok
			? (() => {
					const config = ticketConfigRes.value ?? TICKET_CONFIG_DEFAULTS;
					const panelChannelId = snowflakeOrNull(config.panelChannelId);
					return {
						enabled: config.enabled,
						panelChannelId,
						posted: Boolean(panelChannelId && config.panelMessageId),
						openCount: openTicketsRes.value,
					};
				})()
			: null;

	const starboard = starboardRes.ok
		? (() => {
				const row = starboardRes.value;
				if (!row) {
					return {
						channelId: STARBOARD_SETTINGS_DEFAULTS.channelId,
						emoji: STARBOARD_SETTINGS_DEFAULTS.emoji,
						threshold: STARBOARD_SETTINGS_DEFAULTS.threshold,
					};
				}
				return {
					channelId: snowflakeOrNull(row.channelId),
					emoji: row.emoji,
					threshold: row.threshold,
				};
			})()
		: null;

	return {
		disabledModules,
		features: {
			channels: hasGuild
				? {
						panelChannelId: snowflakeOrNull(guild ? guild.panelChannelId : GUILD_SETTINGS_DEFAULTS.panelChannelId),
						voiceChannelId: snowflakeOrNull(guild ? guild.voiceChannelId : GUILD_SETTINGS_DEFAULTS.voiceChannelId),
						hasDjRole: guild ? Boolean(guild.djRoleId) : Boolean(GUILD_SETTINGS_DEFAULTS.djRoleId),
					}
				: null,
			social: socialRes.ok ? socialRes.value : null,
			profile: hasGuild
				? {
						themePreset: guild ? normalizeThemePreset(guild.themePreset) : GUILD_SETTINGS_DEFAULTS.themePreset,
					}
				: null,
			assets: assetsRes.ok ? { count: assetsRes.value } : null,
			music: hasGuild
				? {
						volume: guild ? guild.volume : GUILD_SETTINGS_DEFAULTS.volume,
						repeat: guild ? normalizeRepeatMode(guild.repeat) : GUILD_SETTINGS_DEFAULTS.repeat,
						related: guild ? guild.related : GUILD_SETTINGS_DEFAULTS.related,
					}
				: null,
			welcome: hasGuild ? summarizeGreeting(guild?.welcome, DEFAULT_GREETINGS.welcome) : null,
			goodbye: hasGuild ? summarizeGreeting(guild?.goodbye, DEFAULT_GREETINGS.goodbye) : null,
			birthday: birthdayRes.ok
				? {
						enabled: birthdayRes.value.card.enabled,
						channelId: snowflakeOrNull(birthdayRes.value.card.channelId),
						sendTime: birthdayRes.value.sendTime,
					}
				: null,
			rolePanels: rolePanelsRes.ok ? { count: rolePanelsRes.value } : null,
			ticket,
			starboard,
			security: securityRes.ok
				? {
						spam: (securityRes.value?.spamLevel ?? "off") !== "off",
						invites: securityRes.value?.inviteFilter ?? false,
						trap: Boolean(securityRes.value?.trapChannelId),
						verify: Boolean(securityRes.value?.gateChannelId),
					}
				: null,
			jtc: hasGuild
				? {
						enabled: guild ? guild.jtcEnabled : GUILD_SETTINGS_DEFAULTS.jtcEnabled,
						markerChannelId: snowflakeOrNull(guild ? guild.jtcMarkerChannelId : GUILD_SETTINGS_DEFAULTS.jtcMarkerChannelId),
					}
				: null,
			counting: hasGuild
				? {
						enabled: guild ? guild.countingEnabled : GUILD_SETTINGS_DEFAULTS.countingEnabled,
						channelId: snowflakeOrNull(guild ? guild.countingChannelId : GUILD_SETTINGS_DEFAULTS.countingChannelId),
					}
				: null,
			customCommands: customCommandsRes.ok ? { count: customCommandsRes.value } : null,
			scheduledMessages: scheduledMessagesRes.ok ? { active: scheduledMessagesRes.value.length } : null,
			giveaways: giveawaysRes.ok ? { running: giveawaysRes.value } : null,
			ai: hasGuild ? chatScopeSummary(guild, "ai") : null,
			emojiEnlarge: hasGuild ? chatScopeSummary(guild, "emojiEnlarge") : null,
			quote: hasGuild ? chatScopeSummary(guild, "quote") : null,
			commandChannels: hasGuild ? { music: chatScopeSummary(guild, "musicCommands"), other: chatScopeSummary(guild, "commands") } : null,
			embedFix: hasGuild
				? {
						...chatScopeSummary(guild, "embedFix"),
						siteCount: guild ? normalizeEmbedFixSites(guild.embedFixSites).length : GUILD_SETTINGS_DEFAULTS.embedFixSites.length,
					}
				: null,
			flight: hasGuild ? chatScopeSummary(guild, "flight") : null,
		},
	};
}
