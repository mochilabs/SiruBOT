import { REPEAT_MODES, THEME_PRESETS } from "@sirubot/utils/guildSettingsContract";
import { z } from "zod";

const id = z.string().regex(/^\d{17,20}$/);
// Channel-scoped feature: server default plus how many channels are explicitly on / off.
const chatScope = z.object({
	enabled: z.boolean(),
	enabledChannelCount: z.number().int().min(0),
	disabledChannelCount: z.number().int().min(0),
});
const greeting = z.object({ enabled: z.boolean(), channelId: id.nullable(), useImage: z.boolean() });

export const serverSummarySchema = z.object({
	disabledModules: z.array(z.string()),
	features: z.object({
		channels: z
			.object({
				panelChannelId: id.nullable(),
				voiceChannelId: id.nullable(),
				hasDjRole: z.boolean(),
			})
			.nullable(),
		social: z.object({ total: z.number().int(), needsAttention: z.number().int() }).nullable(),
		profile: z.object({ themePreset: z.enum(THEME_PRESETS) }).nullable(),
		assets: z.object({ count: z.number().int() }).nullable(),
		music: z.object({ volume: z.number(), repeat: z.enum(REPEAT_MODES), related: z.boolean() }).nullable(),
		welcome: greeting.nullable(),
		goodbye: greeting.nullable(),
		birthday: z.object({ enabled: z.boolean(), channelId: id.nullable(), sendTime: z.string() }).nullable(),
		rolePanels: z.object({ count: z.number().int() }).nullable(),
		ticket: z
			.object({
				enabled: z.boolean(),
				panelChannelId: id.nullable(),
				posted: z.boolean(),
				openCount: z.number().int(),
			})
			.nullable(),
		starboard: z.object({ channelId: id.nullable(), emoji: z.string(), threshold: z.number().int() }).nullable(),
		security: z.object({ spam: z.boolean(), invites: z.boolean(), trap: z.boolean(), verify: z.boolean() }).nullable(),
		jtc: z.object({ enabled: z.boolean(), markerChannelId: id.nullable() }).nullable(),
		counting: z.object({ enabled: z.boolean(), channelId: id.nullable() }).nullable(),
		customCommands: z.object({ count: z.number().int() }).nullable(),
		scheduledMessages: z.object({ active: z.number().int() }).nullable(),
		giveaways: z.object({ running: z.number().int() }).nullable(),
		ai: chatScope.nullable(),
		emojiEnlarge: chatScope.nullable(),
		quote: chatScope.nullable(),
		commandChannels: z.object({ music: chatScope, other: chatScope }).nullable(),
		embedFix: chatScope.extend({ siteCount: z.number().int() }).nullable(),
		flight: chatScope.nullable(),
	}),
});

export type ServerSummary = z.infer<typeof serverSummarySchema>;
