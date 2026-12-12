import { NextResponse } from "next/server";
import { CHAT_TOOL_MODES, normalizeChatToolMode } from "@sirubot/utils/chatTools";
import { validateCustomCommandPrefix } from "@sirubot/utils/customCommand";
import { normalizeAiMode } from "@sirubot/utils/guildSettingsContract";
import { snowflakeSchema } from "@sirubot/utils/snowflake";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { forwardDataApiDelete, notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { normalizeGuildSettings } from "@/lib/guild-settings-mapper";
import { MIXER_SETTING_KEYS, normalizeMixerToggles } from "@/lib/mixer-settings";
import { PANEL_SETTING_KEYS } from "@/lib/panel-settings";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";
import { aiSettingsSchema, guildSettingsSchema, parseSettingBody } from "@/lib/schemas";

const adminGuildPatchSchema = guildSettingsSchema
	.pick({
		volume: true,
		ttsVolume: true,
		ttsDuckLevel: true,
		repeat: true,
		related: true,
		enableController: true,
		djRoleId: true,
		textChannelId: true,
		voiceChannelId: true,
		textChannelInputPlay: true,
		textChannelMode: true,
		textChannelDeleteInput: true,
		jtcEnabled: true,
		jtcCategoryId: true,
		jtcMarkerChannelId: true,
		jtcTemplate: true,
		jtcUserLimit: true,
		silenceSkip: true,
		crossfadeEnabled: true,
		automixEnabled: true,
		crossfadeMs: true,
		normalizationEnabled: true,
		ttsAnnounceMode: true,
		emojiEnlargeMode: true,
		quoteMode: true,
		embedFixMode: true,
		embedFixSuppressOriginal: true,
		embedFixTranslateLang: true,
		countingEnabled: true,
		countingChannelId: true,
		flightEnabled: true,
	})
	.extend({
		aiMode: aiSettingsSchema.shape.mode,
		ttsMode: z.enum(CHAT_TOOL_MODES).optional(),
		customCommandPrefix: z
			.string()
			.superRefine((val, ctx) => {
				const err = validateCustomCommandPrefix(val);
				if (err) {
					ctx.addIssue({ code: "custom", message: err });
				}
			})
			.optional(),
		clearChatHistory: z.boolean().optional(),
	});

const ALLOWED_KEYS = Object.keys(adminGuildPatchSchema.shape);

async function loadGuildDetail(guildId: string) {
	const [guild, chatHistoryCount, socialSubsCount] = await Promise.all([
		db.guild.findUnique({
			where: { id: guildId },
			include: {
				ticketConfig: true,
				_count: {
					select: {
						customCommands: true,
						assets: true,
						tickets: true,
						history: true,
					},
				},
			},
		}),
		db.channelChatHistory.count({ where: { guildId } }),
		db.socialSubscription.count({ where: { guildId } }),
	]);
	if (!guild) return null;

	return {
		...normalizeGuildSettings(guild),
		id: guild.id,
		aiMode: normalizeAiMode(guild.aiMode),
		ttsMode: normalizeChatToolMode(guild.ttsMode),
		customCommandPrefix: guild.customCommandPrefix,
		ticketConfig: guild.ticketConfig,
		counts: {
			customCommands: guild._count.customCommands,
			assets: guild._count.assets,
			tickets: guild._count.tickets,
			history: guild._count.history,
			chatHistoryChannels: chatHistoryCount,
			socialSubscriptions: socialSubsCount,
		},
		createdAt: guild.createdAt.toISOString(),
		updatedAt: guild.updatedAt.toISOString(),
	};
}

export const GET = createGuildApiHandler({
	role: "admin",
	rate: READ_RATE,
	key: "admin-guild-detail-get",
	handler: async ({ params }) => {
		const idParsed = snowflakeSchema.safeParse(params.id);
		if (!idParsed.success) {
			return NextResponse.json({ error: "올바른 Discord 서버 ID 형식이 아니에요." }, { status: 400 });
		}
		const detail = await loadGuildDetail(idParsed.data);
		if (!detail) {
			return NextResponse.json({ error: "등록된 서버 데이터를 찾을 수 없어요." }, { status: 404 });
		}
		return NextResponse.json({ guild: detail });
	},
});

export const PATCH = createGuildApiHandler({
	role: "admin",
	rate: WRITE_RATE,
	key: "admin-guild-detail-patch",
	handler: async ({ params, request }) => {
		const idParsed = snowflakeSchema.safeParse(params.id);
		if (!idParsed.success) {
			return NextResponse.json({ error: "올바른 Discord 서버 ID 형식이 아니에요." }, { status: 400 });
		}
		const guildId = idParsed.data;
		const parsed = await parseSettingBody(request, adminGuildPatchSchema, ALLOWED_KEYS);
		if (!parsed.ok) return parsed.response;

		const { clearChatHistory, ...fields } = parsed.data;
		const updateData: Record<string, unknown> = { ...normalizeMixerToggles(fields) };

		if (fields.customCommandPrefix !== undefined) {
			updateData.customCommandPrefix = fields.customCommandPrefix.trim();
		}

		if (Object.keys(updateData).length > 0) {
			await db.guild.upsert({
				where: { id: guildId },
				create: { id: guildId, ...updateData },
				update: updateData,
			});
		}

		if (clearChatHistory) {
			await db.channelChatHistory.deleteMany({ where: { guildId } });
		}

		const touchesMixer = MIXER_SETTING_KEYS.some(
			(key) => key in updateData,
		);
		const touchesPanel = PANEL_SETTING_KEYS.some((key) => key in updateData);
		notifyGuildSettingsChanged(guildId, touchesMixer ? "mixer" : touchesPanel ? "panel" : undefined).catch((error) => {
			console.warn(`Failed to notify guild settings change from admin (guild ${guildId}):`, error);
		});

		const detail = await loadGuildDetail(guildId);
		return NextResponse.json({ guild: detail });
	},
});

export const DELETE = createGuildApiHandler({
	role: "admin",
	rate: WRITE_RATE,
	key: "admin-guild-detail-delete",
	handler: async ({ params }) => {
		const idParsed = snowflakeSchema.safeParse(params.id);
		if (!idParsed.success) {
			return NextResponse.json({ error: "올바른 Discord 서버 ID 형식이 아니에요." }, { status: 400 });
		}
		const guildId = idParsed.data;
		// 스토리지 파일·알림 웹후크까지 지워야 해서 data-api의 서버 데이터 정리를 그대로 써요.
		const result = await forwardDataApiDelete<{ ok: true }>(`/v1/guilds/${guildId}/data`, undefined, { timeoutMs: 60_000 });
		if (!result.ok) {
			console.error(`Failed to delete guild data (guild ${guildId}): ${result.status} ${result.message ?? ""}`);
			return NextResponse.json(
				{ error: result.message ?? "서버 데이터를 삭제하지 못했어요." },
				{ status: result.status >= 500 ? 502 : result.status },
			);
		}
		notifyGuildSettingsChanged(guildId).catch(() => null);
		return NextResponse.json({ ok: true });
	},
});
