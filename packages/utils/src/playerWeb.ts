import { z } from 'zod';
import {
	EQ_BAND_COUNT,
	EQ_PRESET_MAX_PER_USER,
	EQ_PRESET_NAME_MAX_LENGTH,
	eqPresetNameSchema,
	userEqPresetSchema,
	spatialAudioChangeSchema
} from './audioFilters.js';
import { MUSIC_CHART_SIZE, musicChartIdSchema } from './charts.js';
import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from './playerLimits.js';
import { isPublicHttpUrl } from './publicHost.js';
import { redisIdSchema } from './redisChannels.js';

export const playerWebKindSchema = z.enum([
	'search',
	'play',
	'play-playlist',
	'play-chart',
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
	'queue-remove-mine',
	'queue-move',
	'queue-jump',
	'seek',
	'previous',
	'filter-toggles',
	'filter-eq',
	'filter-preset-builtin',
	'filter-preset-user',
	'filter-spatial',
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

// Public http/https only to prevent SSRF via Lavalink.
export const playerWebPlayUriSchema = z
	.string()
	.max(500)
	.url('재생 주소는 올바른 URL이어야 해요.')
	.regex(/^https?:\/\//i, '재생 주소는 http/https로 시작해야 해요.')
	.refine(isPublicHttpUrl, '내부 또는 사설 네트워크 주소는 재생할 수 없어요.');

export const playerWebPlayRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('play'),
	uri: playerWebPlayUriSchema
});
export type PlayerWebPlayRequest = z.infer<typeof playerWebPlayRequestSchema>;

export const PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS = 500;

export const playerWebPlayPlaylistRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('play-playlist'),
	playlistId: z.string().uuid(),
	trackIds: z.array(z.string().min(1).max(64)).min(1).max(PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS).optional()
});
export type PlayerWebPlayPlaylistRequest = z.infer<typeof playerWebPlayPlaylistRequestSchema>;

export const playerWebPlayChartRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('play-chart'),
	chartId: musicChartIdSchema,
	count: z.number().int().min(1).max(MUSIC_CHART_SIZE)
});
export type PlayerWebPlayChartRequest = z.infer<typeof playerWebPlayChartRequestSchema>;

const QUEUE_INDEX_MAX = 999;
export const PLAYER_WEB_SEEK_MAX_MS = 86_400_000;

const queueIndexSchema = z.number().int().min(0).max(QUEUE_INDEX_MAX);
// The queue moves on while a request travels, so the uid decides which track is meant; the index is the fallback for older dashboards.
const queueTrackUidSchema = z.string().min(1).max(64).optional();
const rawEqBandsSchema = z.array(z.number().finite()).length(EQ_BAND_COUNT);
const userEqPresetRawSchema = z.object({
	id: z.string().uuid(),
	name: z.string().min(1).max(EQ_PRESET_NAME_MAX_LENGTH),
	bands: rawEqBandsSchema
});

const controlBase = playerWebRequestBase.extend({ kind: z.literal('control') }).shape;

export const playerWebControlRequestSchema = z.discriminatedUnion('action', [
	z.object({ ...controlBase, action: z.literal('volume'), value: z.number().int().min(MUSIC_VOLUME_MIN).max(MUSIC_VOLUME_MAX) }),
	z.object({ ...controlBase, action: z.literal('pause') }),
	z.object({ ...controlBase, action: z.literal('resume') }),
	z.object({ ...controlBase, action: z.literal('skip') }),
	z.object({ ...controlBase, action: z.literal('stop') }),
	z.object({ ...controlBase, action: z.literal('repeat') }),
	z.object({ ...controlBase, action: z.literal('queue-shuffle') }),
	z.object({ ...controlBase, action: z.literal('queue-clear') }),
	z.object({ ...controlBase, action: z.literal('queue-remove-mine') }),
	z.object({ ...controlBase, action: z.literal('queue-remove'), index: queueIndexSchema, uid: queueTrackUidSchema }),
	z
		.object({
			...controlBase,
			action: z.literal('queue-move'),
			from: queueIndexSchema,
			to: queueIndexSchema,
			uid: queueTrackUidSchema,
			toUid: queueTrackUidSchema
		})
		.refine((body) => body.from !== body.to, { message: '같은 위치로는 이동할 수 없어요.' }),
	z.object({ ...controlBase, action: z.literal('queue-jump'), index: queueIndexSchema, uid: queueTrackUidSchema }),
	z.object({ ...controlBase, action: z.literal('seek'), positionMs: z.number().int().min(0).max(PLAYER_WEB_SEEK_MAX_MS) }),
	z.object({ ...controlBase, action: z.literal('previous') }),
	z.object({ ...controlBase, action: z.literal('filter-toggles'), toggles: z.array(z.string()).max(10) }),
	z.object({ ...controlBase, action: z.literal('filter-eq'), bands: rawEqBandsSchema }),
	z.object({ ...controlBase, action: z.literal('filter-preset-builtin'), presetId: eqPresetNameSchema }),
	z.object({ ...controlBase, action: z.literal('filter-preset-user'), presetId: z.string().uuid() }),
	z.object({ ...controlBase, action: z.literal('filter-spatial'), spatial: spatialAudioChangeSchema }),
	z.object({ ...controlBase, action: z.literal('filter-reset') })
]);
export type PlayerWebControlRequest = z.infer<typeof playerWebControlRequestSchema>;

export const playerWebVoiceContextRequestSchema = playerWebRequestBase.extend({ kind: z.literal('voice-context') });

export const playerWebFilterPresetListRequestSchema = playerWebRequestBase.extend({ kind: z.literal('filter-preset-list') });
export type PlayerWebFilterPresetListRequest = z.infer<typeof playerWebFilterPresetListRequestSchema>;
export const playerWebFilterPresetSaveRequestSchema = playerWebRequestBase.extend({
	kind: z.literal('filter-preset-save'),
	presetId: z.string().uuid().optional(),
	name: eqPresetNameSchema,
	bands: rawEqBandsSchema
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
	sharesBotVoice: z.boolean().optional(),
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
	filterPresets: z.array(userEqPresetRawSchema).max(EQ_PRESET_MAX_PER_USER).optional(),
	filterPreset: userEqPresetRawSchema.optional()
});
export type PlayerWebResponse = z.infer<typeof playerWebResponseSchema>;
export { userEqPresetSchema };
