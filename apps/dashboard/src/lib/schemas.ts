import { NextResponse } from "next/server";
import { EMBED_FIX_SITES, EMBED_FIX_TRANSLATE_LANGS } from "@sirubot/utils/chatTools";
import {
	CHANNEL_TOGGLE_FIELDS,
	channelToggleOverlap,
	CROSSFADE_MS_RANGE,
	JTC_TEMPLATE_MAX_LENGTH,
	JTC_USER_LIMIT_RANGE,
	MUSIC_VOLUME_RANGE,
	PANEL_INPUT_MODES,
	REPEAT_MODES,
	SPONSORBLOCK_SEGMENTS,
	THEME_PRESETS,
	TTS_ANNOUNCE_MODES,
	TTS_DUCK_LEVEL_RANGE,
	TTS_VOLUME_RANGE,
} from "@sirubot/utils/guildSettingsContract";
import { BOT_MODULES } from "@sirubot/utils/modules";
import { z } from "zod";

const snowflake = z.string().regex(/^\d{17,20}$/, "올바른 ID 형식이 아니에요.");
const nullableSnowflake = snowflake.nullable();

const CHANNEL_VALUES_MAX = 500;
const channelValueList = (label: string) =>
	z
		.array(snowflake, "채널 ID 목록이 올바르지 않아요.")
		.max(CHANNEL_VALUES_MAX, `${label} 채널은 최대 ${CHANNEL_VALUES_MAX}개까지 등록할 수 있어요.`)
		.optional();

/** Rejects a body that puts the same channel in both the on and off list. */
function rejectChannelOverlap(
	body: Record<string, unknown>,
	ctx: z.RefinementCtx,
	pairs: ReadonlyArray<{ enabledChannelIds: string; disabledChannelIds: string }>,
) {
	for (const pair of pairs) {
		const enabled = body[pair.enabledChannelIds] as string[] | undefined;
		const disabled = body[pair.disabledChannelIds] as string[] | undefined;
		if (!enabled || !disabled) continue;
		if (channelToggleOverlap(enabled, disabled).length === 0) continue;
		ctx.addIssue({ code: "custom", path: [pair.disabledChannelIds], message: "같은 채널을 켜짐과 꺼짐에 함께 넣을 수 없어요." });
	}
}

export const aiSettingsSchema = z
	.object({
		enabled: z.boolean("기본값은 켜짐/꺼짐만 선택할 수 있어요.").optional(),
		enabledChannelIds: channelValueList("켠"),
		disabledChannelIds: channelValueList("끈"),
	})
	.superRefine((body, ctx) => rejectChannelOverlap(body, ctx, [{ enabledChannelIds: "enabledChannelIds", disabledChannelIds: "disabledChannelIds" }]));

// Unrefined field set, for routes that pick a subset (.pick() throws on refined objects).
export const guildSettingsFieldsSchema = z.object({
	volume: z
		.number()
		.int("볼륨은 정수로 입력해 주세요.")
		.min(MUSIC_VOLUME_RANGE.min, `볼륨은 ${MUSIC_VOLUME_RANGE.min} 이상이어야 해요.`)
		.max(MUSIC_VOLUME_RANGE.max, `볼륨은 ${MUSIC_VOLUME_RANGE.max} 이하여야 해요.`)
		.optional(),
	ttsVolume: z
		.number()
		.int("볼륨은 정수로 입력해 주세요.")
		.min(TTS_VOLUME_RANGE.min, `볼륨은 ${TTS_VOLUME_RANGE.min} 이상이어야 해요.`)
		.max(TTS_VOLUME_RANGE.max, `볼륨은 ${TTS_VOLUME_RANGE.max} 이하여야 해요.`)
		.optional(),
	ttsDuckLevel: z
		.number()
		.min(TTS_DUCK_LEVEL_RANGE.min, "덕킹 볼륨은 0 이상이어야 해요.")
		.max(TTS_DUCK_LEVEL_RANGE.max, "덕킹 볼륨은 1 이하여야 해요.")
		.optional(),
	repeat: z.enum(REPEAT_MODES, "반복 모드가 올바르지 않아요.").optional(),
	related: z.boolean().optional(),
	enableController: z.boolean().optional(),
	sponsorBlockSegments: z.array(z.enum(SPONSORBLOCK_SEGMENTS, "SponsorBlock 구간이 올바르지 않아요.")).max(SPONSORBLOCK_SEGMENTS.length).optional(),
	djRoleId: nullableSnowflake.optional(),
	panelChannelId: nullableSnowflake.optional(),
	voiceChannelId: nullableSnowflake.optional(),
	panelInputMode: z.enum(PANEL_INPUT_MODES, "패널 입력 동작이 올바르지 않아요.").optional(),
	panelLyrics: z.boolean().optional(),
	jtcEnabled: z.boolean().optional(),
	jtcCategoryId: nullableSnowflake.optional(),
	jtcMarkerChannelId: nullableSnowflake.optional(),
	jtcTemplate: z
		.string()
		.min(1, "방 이름 템플릿을 입력해 주세요.")
		.max(JTC_TEMPLATE_MAX_LENGTH, `템플릿은 ${JTC_TEMPLATE_MAX_LENGTH}자 이하로 입력해 주세요.`)
		.optional(),
	jtcUserLimit: z
		.number()
		.int("인원 제한은 정수로 입력해 주세요.")
		.min(JTC_USER_LIMIT_RANGE.min, "인원 제한은 0 이상이어야 해요.")
		.max(JTC_USER_LIMIT_RANGE.max, `인원 제한은 ${JTC_USER_LIMIT_RANGE.max} 이하여야 해요.`)
		.optional(),
	silenceSkip: z.boolean().optional(),
	crossfadeEnabled: z.boolean().optional(),
	automixEnabled: z.boolean().optional(),
	crossfadeMs: z
		.number()
		.int("크로스페이드 시간은 정수로 입력해 주세요.")
		.min(CROSSFADE_MS_RANGE.min, "크로스페이드 시간은 0.5초 이상이어야 해요.")
		.max(CROSSFADE_MS_RANGE.max, "크로스페이드 시간은 15초 이하여야 해요.")
		.optional(),
	normalizationEnabled: z.boolean().optional(),
	fairQueueEnabled: z.boolean().optional(),
	// Omit .default(): zod fills it for absent keys and a partial PUT would overwrite the stored value.
	ttsAnnounceMode: z.enum(TTS_ANNOUNCE_MODES).optional(),
	// Channel-scoped features: server default + channels explicitly turned on / off.
	emojiEnlargeEnabled: z.boolean("이모지 확대 기본값이 올바르지 않아요.").optional(),
	emojiEnlargeEnabledChannelIds: channelValueList("켠"),
	emojiEnlargeDisabledChannelIds: channelValueList("끈"),
	quoteEnabled: z.boolean("메시지 인용 기본값이 올바르지 않아요.").optional(),
	quoteEnabledChannelIds: channelValueList("켠"),
	quoteDisabledChannelIds: channelValueList("끈"),
	embedFixEnabled: z.boolean("임베드 복구 기본값이 올바르지 않아요.").optional(),
	embedFixEnabledChannelIds: channelValueList("켠"),
	embedFixDisabledChannelIds: channelValueList("끈"),
	musicCommandsEnabled: z.boolean("음악 명령어 기본값이 올바르지 않아요.").optional(),
	musicCommandsEnabledChannelIds: channelValueList("켠"),
	musicCommandsDisabledChannelIds: channelValueList("끈"),
	commandsEnabled: z.boolean("명령어 기본값이 올바르지 않아요.").optional(),
	commandsEnabledChannelIds: channelValueList("켠"),
	commandsDisabledChannelIds: channelValueList("끈"),
	embedFixSites: z
		.array(z.enum(EMBED_FIX_SITES, "임베드 복구 사이트가 올바르지 않아요."))
		.max(EMBED_FIX_SITES.length, `사이트는 최대 ${EMBED_FIX_SITES.length}개까지 선택할 수 있어요.`)
		.optional(),
	embedFixSuppressOriginal: z.boolean().optional(),
	embedFixTranslateLang: z.enum(EMBED_FIX_TRANSLATE_LANGS, "임베드 번역 언어가 올바르지 않아요.").optional(),
	countingEnabled: z.boolean().optional(),
	countingChannelId: nullableSnowflake.optional(),
	flightEnabled: z.boolean("항공편 조회 기본값이 잘못됐어요.").optional(),
	flightEnabledChannelIds: channelValueList("켠"),
	flightDisabledChannelIds: channelValueList("끈"),
	// Omit .default() so partial PUTs do not overwrite themePreset.
	themePreset: z.enum(THEME_PRESETS, "테마가 올바르지 않아요.").optional(),
	disabledModules: z.array(z.string().max(32, "기능 항목이 올바르지 않아요."), "기능 목록이 올바르지 않아요.").max(BOT_MODULES.length, "기능 목록이 올바르지 않아요.").optional(),
});

export const guildSettingsSchema = guildSettingsFieldsSchema.superRefine((body, ctx) =>
	rejectChannelOverlap(body, ctx, [
		CHANNEL_TOGGLE_FIELDS.emojiEnlarge,
		CHANNEL_TOGGLE_FIELDS.quote,
		CHANNEL_TOGGLE_FIELDS.embedFix,
		CHANNEL_TOGGLE_FIELDS.flight,
		CHANNEL_TOGGLE_FIELDS.musicCommands,
		CHANNEL_TOGGLE_FIELDS.commands,
	]),
);

export const GUILD_SETTING_KEYS = Object.keys(guildSettingsSchema.shape);

export type GuildSettings = Required<z.infer<typeof guildSettingsSchema>>;

export { GUILD_SETTINGS_DEFAULTS } from "./guild-settings-defaults";

export const jtcSetupSchema = z.object({
	categoryId: snowflake,
	markerChannelName: z
		.string()
		.trim()
		.min(1, "입장용 채널 이름을 입력해 주세요.")
		.max(100, "입장용 채널 이름은 100자 이하로 입력해 주세요.")
		.optional(),
});

function unknownKeys(body: unknown, allowed: readonly string[]): string[] {
	if (!body || typeof body !== "object" || Array.isArray(body)) return [];
	return Object.keys(body).filter((key) => !allowed.includes(key));
}

export function zodError(error: z.ZodError): string {
	const issue = error.issues[0];
	if (!issue) return "요청 형식이 올바르지 않아요.";
	const path = issue.path.join(".");
	return path ? `${path}: ${issue.message}` : issue.message;
}

export type SettingBodyResult<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

export async function parseSettingBody<S extends z.ZodTypeAny>(
	request: Request,
	schema: S,
	allowedKeys: readonly string[],
	invalidMessage?: string,
): Promise<SettingBodyResult<z.infer<S>>> {
	const body: unknown = await request.json().catch(() => null);
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return { ok: false, response: NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 }) };
	}

	const unknown = unknownKeys(body, allowedKeys);
	if (unknown.length > 0) {
		return {
			ok: false,
			response: NextResponse.json(
				{ error: `지원하지 않는 설정 항목이 있어요: ${unknown.join(", ")}` },
				{ status: 400 },
			),
		};
	}

	const parsed = schema.safeParse(body);
	if (!parsed.success) {
		return { ok: false, response: NextResponse.json({ error: invalidMessage ?? zodError(parsed.error) }, { status: 400 }) };
	}
	return { ok: true, data: parsed.data };
}
