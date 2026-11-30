import { z } from 'zod';
import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from './playerLimits.js';
import { redisIdSchema } from './redisChannels.js';

export const playerWebKindSchema = z.enum([
	'search',
	'play',
	'play-playlist',
	'control',
	'voice-context',
	'filter-preset-list',
	'filter-preset-save',
	'filter-preset-delete'
]);
export type PlayerWebKind = z.infer<typeof playerWebKindSchema>;

export const playerWebControlActionSchema = z.enum([
	'volume',
	'pause',
	'resume',
	'skip',
	'stop',
	'repeat',
	'queue-shuffle',
	'queue-clear',
	'queue-remove',
	'queue-move',
	'queue-jump',
	'seek',
	'previous',
	'filter-toggles',
	'filter-eq',
	'filter-preset-builtin',
	'filter-preset-user',
	'filter-reset'
]);
export type PlayerWebControlAction = z.infer<typeof playerWebControlActionSchema>;

export const PLAYER_WEB_MAX_SEARCH_TRACKS = 20;
export const PLAYER_WEB_CODE_SEARCH_EMPTY = 'search_empty';

export const playerWebTrackSchema = z.object({
	title: z.string(),
	author: z.string(),
	durationMs: z.number(),
	artworkUrl: z.string().max(500).nullable(),
	uri: z.string(),
	sourceName: z.string().nullable(),
	isStream: z.boolean()
});
export type PlayerWebTrack = z.infer<typeof playerWebTrackSchema>;

export const playerWebPlayOutcomeSchema = z.object({
	status: z.enum(['started', 'queued']),
	title: z.string().max(500),
	count: z.number().int().min(1),
	position: z.number().int().min(1).optional()
});
export type PlayerWebPlayOutcome = z.infer<typeof playerWebPlayOutcomeSchema>;

const playerWebRequestBase = z.object({
	requestId: z.string().uuid(),
	guildId: redisIdSchema,
	userId: redisIdSchema,
	kind: playerWebKindSchema
});

export const playerWebSearchRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('search'),
	query: z.string().trim().min(1).max(200)
});
export type PlayerWebSearchRequest = z.infer<typeof playerWebSearchRequestSchema>;

// http/https only to prevent SSRF via Lavalink.
export const playerWebPlayUriSchema = z
	.string()
	.max(500)
	.url('재생 주소는 올바른 URL이어야 해요.')
	.regex(/^https?:\/\//i, '재생 주소는 http/https로 시작해야 해요.');

export const playerWebPlayRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('play'),
	uri: playerWebPlayUriSchema
});
export type PlayerWebPlayRequest = z.infer<typeof playerWebPlayRequestSchema>;

export const PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS = 100;

export const playerWebPlayPlaylistRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('play-playlist'),
	playlistId: z.string().uuid(),
	trackIds: z.array(z.string().min(1).max(64)).min(1).max(PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS).optional()
});
export type PlayerWebPlayPlaylistRequest = z.infer<typeof playerWebPlayPlaylistRequestSchema>;

const QUEUE_INDEX_MAX = 999;
export const PLAYER_WEB_SEEK_MAX_MS = 86_400_000;

export const playerWebControlRequestSchema = playerWebRequestBase
	.extend({
		kind: z.literal('control'),
		action: playerWebControlActionSchema,
		value: z.number().int().min(MUSIC_VOLUME_MIN).max(MUSIC_VOLUME_MAX).optional(),
		index: z.number().int().min(0).max(QUEUE_INDEX_MAX).optional(),
		from: z.number().int().min(0).max(QUEUE_INDEX_MAX).optional(),
		to: z.number().int().min(0).max(QUEUE_INDEX_MAX).optional(),
		positionMs: z.number().int().min(0).max(PLAYER_WEB_SEEK_MAX_MS).optional(),
		toggles: z.array(z.string()).max(10).optional(),
		bands: z.array(z.number().finite()).length(10).optional(),
		presetId: z.string().optional()
	})
	.superRefine((body, ctx) => {
		if (body.action === 'volume' && typeof body.value !== 'number') {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: `volume 제어에는 value(${MUSIC_VOLUME_MIN}~${MUSIC_VOLUME_MAX})가 필요해요.`
			});
		}
		if ((body.action === 'queue-remove' || body.action === 'queue-jump') && typeof body.index !== 'number') {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: `${body.action} 제어에는 index(0 이상 정수)가 필요해요.`
			});
		}
		if (body.action === 'seek' && typeof body.positionMs !== 'number') {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'seek 제어에는 positionMs(0 이상 정수)가 필요해요.'
			});
		}
		if (body.action === 'queue-move') {
			if (typeof body.from !== 'number' || typeof body.to !== 'number') {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					message: 'queue-move 제어에는 from·to(0 이상 정수)가 필요해요.'
				});
			} else if (body.from === body.to) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					message: '같은 위치로는 이동할 수 없어요.'
				});
			}
		}
		if (body.action === 'filter-toggles' && !Array.isArray(body.toggles)) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'filter-toggles 제어에는 toggles 배열이 필요해요.'
			});
		}
		if (body.action === 'filter-eq' && !Array.isArray(body.bands)) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'filter-eq 제어에는 10개 대역의 bands 배열이 필요해요.'
			});
		}
		if (body.action === 'filter-preset-builtin' && !z.string().trim().min(1).max(32).safeParse(body.presetId).success) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'filter-preset-builtin 제어에는 presetId(1~32자)가 필요해요.'
			});
		}
		if (body.action === 'filter-preset-user' && !z.string().uuid().safeParse(body.presetId).success) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'filter-preset-user 제어에는 UUID 형식의 presetId가 필요해요.'
			});
		}
	});
export type PlayerWebControlRequest = z.infer<typeof playerWebControlRequestSchema>;

export const playerWebVoiceContextRequestSchema = playerWebRequestBase.extend({ kind: z.literal('voice-context') });

export const playerWebFilterPresetListRequestSchema = playerWebRequestBase.extend({ kind: z.literal('filter-preset-list') });
export type PlayerWebFilterPresetListRequest = z.infer<typeof playerWebFilterPresetListRequestSchema>;
export const playerWebFilterPresetSaveRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('filter-preset-save'),
	presetId: z.string().uuid().optional(),
	name: z.string().trim().min(1).max(32),
	bands: z.array(z.number().finite()).length(10)
});
export type PlayerWebFilterPresetSaveRequest = z.infer<typeof playerWebFilterPresetSaveRequestSchema>;
export const playerWebFilterPresetDeleteRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('filter-preset-delete'),
	presetId: z.string().uuid()
});
export type PlayerWebFilterPresetDeleteRequest = z.infer<typeof playerWebFilterPresetDeleteRequestSchema>;
export type PlayerWebVoiceContextRequest = z.infer<typeof playerWebVoiceContextRequestSchema>;

export const playerWebRequestBaseSchema = playerWebRequestBase;
export type PlayerWebRequestBase = z.infer<typeof playerWebRequestBase>;

export const playerVoiceContextSchema = z.object({
	inVoice: z.boolean(),
	voiceChannelName: z.string().nullable(),
	botVoiceChannelName: z.string().nullable().optional(),
	canControl: z.boolean(),
	canPlay: z.boolean()
});
export type PlayerVoiceContext = z.infer<typeof playerVoiceContextSchema>;

export const playerWebResponseSchema = z.object({
	requestId: z.string().uuid(),
	guildId: redisIdSchema,
	kind: playerWebKindSchema,
	error: z.string().optional(),
	code: z.string().optional(),
	tracks: z.array(playerWebTrackSchema).max(PLAYER_WEB_MAX_SEARCH_TRACKS).optional(),
	voice: playerVoiceContextSchema.optional(),
	play: playerWebPlayOutcomeSchema.optional(),
	filterPresets: z
		.array(z.object({ id: z.string().uuid(), name: z.string().min(1).max(32), bands: z.array(z.number().finite()).length(10) }))
		.max(20)
		.optional(),
	filterPreset: z.object({ id: z.string().uuid(), name: z.string().min(1).max(32), bands: z.array(z.number().finite()).length(10) }).optional()
});
export type PlayerWebResponse = z.infer<typeof playerWebResponseSchema>;
