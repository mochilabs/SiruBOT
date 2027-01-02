import { z } from 'zod';
import { EQ_BAND_COUNT, EQ_PRESET_NAME_MAX_LENGTH, spatialAudioSchema } from './audioFilters.js';
import { REPEAT_MODES } from './guildSettingsContract.js';
import { redisIdSchema } from './redisChannels.js';

export const PLAYER_STATE_QUEUE_MAX = 200;

export const queuedTrackSummarySchema = z.object({
	uid: z.string().optional(),
	title: z.string(),
	author: z.string(),
	durationMs: z.number(),
	artworkUrl: z.string().nullable(),
	uri: z.string().nullable().optional(),
	isStream: z.boolean(),
	requesterName: z.string().nullable()
});

export const playerStateSchema = z.object({
	guildId: redisIdSchema,
	playing: z.boolean(),
	paused: z.boolean(),
	positionMs: z.number(),
	durationMs: z.number(),
	trackTitle: z.string().nullable(),
	trackAuthor: z.string().nullable(),
	artworkUrl: z.string().nullable(),
	trackUri: z.string().nullable().optional(),
	isStream: z.boolean(),
	queue: z.array(queuedTrackSummarySchema).max(PLAYER_STATE_QUEUE_MAX),
	queueLength: z.number(),
	repeatMode: z.enum(REPEAT_MODES),
	volume: z.number(),
	requesterName: z.string().nullable(),
	requesterAvatarUrl: z.string().nullable().optional(),
	sourceName: z.string().nullable(),
	updatedAt: z.number(),
	filters: z
		.object({
			toggles: z.array(z.string()),
			eq: z.array(z.number().finite()).length(EQ_BAND_COUNT),
			eqPreset: z
				.object({
					kind: z.enum(['builtin', 'user']),
					id: z.string().min(1),
					name: z.string().min(1).max(EQ_PRESET_NAME_MAX_LENGTH),
					modified: z.boolean()
				})
				.nullable(),
			// A sound this version doesn't know must not drop the whole player state.
			spatial: spatialAudioSchema.optional().catch(undefined)
		})
		.optional(),
	// Tombstone set when queue ends or player is destroyed; playerHub clears the entry instead of caching.
	ended: z.boolean().optional()
});
export const playerStateResponseSchema = z.object({
	...playerStateSchema.shape,
	ageMs: z.number(),
	stale: z.boolean()
});

export type QueuedTrackSummary = z.infer<typeof queuedTrackSummarySchema>;
export type PlayerStatePayload = z.infer<typeof playerStateSchema>;
export type PlayerStateResponse = z.infer<typeof playerStateResponseSchema>;
