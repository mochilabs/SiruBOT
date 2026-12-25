import { playlistImportRpc, type PlaylistImportRequest } from '@sirubot/utils';
import type { PlaylistImportResult } from '@sirubot/utils/playlistImport';
import { getLogger } from '../utils/logger.ts';
import { createRequestReplyHub, type HubFailureReason } from '../utils/requestReplyHub.ts';

const logger = getLogger('playlistImportHub');

// Covers the bot's own limits: 25 s to load the list plus the database write.
const TIMEOUT_MS = 45_000;
const PENDING_LIMIT = 50;

export type PlaylistImportHubResult =
	{ ok: true; result: PlaylistImportResult } | { ok: false; reason: HubFailureReason; message: string | null; code?: string };

export const hub = createRequestReplyHub<typeof playlistImportRpc, { userId: string }, PlaylistImportHubResult>({
	name: 'playlist import hub',
	label: 'playlist import',
	mismatch: 'request mismatch',
	requestLabel: 'Playlist import request',
	logger,
	contract: playlistImportRpc,
	capacity: PENDING_LIMIT,
	matches: () => true,
	toResult: (response) =>
		response.result && !response.error
			? { ok: true, result: response.result }
			: { ok: false, reason: 'bot_error', message: response.error ?? null, ...(response.code ? { code: response.code } : {}) },
	timeoutResult: () => ({ ok: false, reason: 'timeout', message: null }),
	unavailableResult: () => ({ ok: false, reason: 'redis_unavailable', message: null })
});

export const startPlaylistImportHub = (redisUrl: string | undefined): Promise<void> => hub.start(redisUrl);

export const stopPlaylistImportHub = (): Promise<void> => hub.stop();

export function requestPlaylistImport(payload: PlaylistImportRequest): Promise<PlaylistImportHubResult> {
	return hub.request({
		requestId: payload.requestId,
		payload,
		meta: { userId: payload.userId },
		timeoutMs: TIMEOUT_MS,
		logContext: `user ${payload.userId}`
	});
}
