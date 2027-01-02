import { z } from 'zod';
import { PLAYLIST_IMPORT_LINK_MAX_LENGTH } from './playlistImport.js';
import { redisIdSchema } from './redisChannels.js';

export const playlistImportBodySchema = z.object({
	userId: redisIdSchema.regex(/^\d+$/, 'Discord 사용자 ID 형식이 아니에요.'),
	link: z.string().trim().min(1).max(PLAYLIST_IMPORT_LINK_MAX_LENGTH),
	/** Absent: a new playlist named after the source. */
	playlistId: z.string().uuid().optional()
});

export const playlistImportRequestSchema = playlistImportBodySchema.extend({ requestId: z.string().uuid() });
export type PlaylistImportRequest = z.infer<typeof playlistImportRequestSchema>;

const countSchema = z.number().int().nonnegative();

export const playlistImportResponseSchema = z.object({
	requestId: z.string().uuid(),
	result: z
		.object({
			playlistId: z.string(),
			playlistName: z.string(),
			created: z.boolean(),
			added: countSchema,
			duplicates: countSchema,
			missing: countSchema,
			overLimit: countSchema
		})
		.optional(),
	error: z.string().optional(),
	code: z.string().optional()
});
