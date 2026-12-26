import { PLAYER_STATE_QUEUE_MAX, playerStateChannel, type PlayerStatePayload, type QueuedTrackSummary } from '@sirubot/utils';
import { wrapRedisMessage } from '@sirubot/utils/redisEnvelope';
import type { Track } from 'lavalink-client';
import { getUserQueuedTracks } from './autoPlayRelated.ts';
import { nowPlayingTrack } from './player/nowPlaying.ts';
import { ensureTrackUid } from './queue/queueWrapper.ts';
import { isTtsClip, requesterIdOf, requesterUsernameOf, resolveRequesterAvatarUrl, resolveRequesterName } from './requester.ts';
import type { CustomPlayer } from './player/customPlayer.ts';
import { lavalinkConfig, type LavalinkDeps } from './deps.ts';

const IMMEDIATE_INTERVAL_MS = 5_000;
const POSITION_JUMP_THRESHOLD_MS = 1_500;

function getPublishTracker(deps: LavalinkDeps) {
	return deps.playerStatePublishTracker;
}

function summarizeTrack(track: CustomPlayer['queue']['current'], requesterName: string | null): QueuedTrackSummary | null {
	if (!track) return null;
	return {
		title: track.info.title?.slice(0, 200) ?? '알 수 없는 곡',
		author: track.info.author?.slice(0, 120) ?? '알 수 없는 아티스트',
		durationMs: track.info.duration ?? 0,
		artworkUrl: track.info.artworkUrl ?? null,
		uri: isTtsClip(track) ? null : (track.info.uri ?? null),
		isStream: track.info.isStream ?? false,
		requesterName
	};
}

/** lavalink-client sets this as soon as destroy() starts; frames sent after it would revive the hub entry after `ended`. */
export function isPlayerDestroying(player: CustomPlayer): boolean {
	return player.getData?.('internal_destroystatus') === true;
}

function clampedPositionMs(player: CustomPlayer, durationMs: number, isStream: boolean): number {
	const position = Math.max(0, player.position ?? 0);
	return durationMs > 0 && !isStream ? Math.min(durationMs, position) : position;
}

export function buildPlayerStatePayload(deps: LavalinkDeps, player: CustomPlayer): PlayerStatePayload {
	const current = nowPlayingTrack(player);
	const durationMs = current?.info.duration ?? 0;
	const isStream = current?.info.isStream ?? false;
	const queued = getUserQueuedTracks(player);
	const requesterId = requesterIdOf(current ?? undefined);

	return {
		guildId: player.guildId,
		playing: player.playing,
		paused: player.paused,
		positionMs: clampedPositionMs(player, durationMs, isStream),
		durationMs,
		trackTitle: current?.info.title?.slice(0, 200) ?? null,
		trackAuthor: current?.info.author?.slice(0, 120) ?? null,
		artworkUrl: current?.info.artworkUrl ?? null,
		trackUri: isTtsClip(current) ? null : (current?.info.uri ?? null),
		isStream,
		queue: queued.slice(0, PLAYER_STATE_QUEUE_MAX).map((track) => {
			const summary = summarizeTrack(
				track as CustomPlayer['queue']['current'],
				resolveRequesterName(deps, player, requesterIdOf(track as Track), requesterUsernameOf(track as Track))
			)!;
			return { uid: ensureTrackUid(track), ...summary };
		}),
		queueLength: queued.length,
		repeatMode: player.repeatMode,
		volume: player.volume,
		requesterName: resolveRequesterName(deps, player, requesterId, requesterUsernameOf(current ?? undefined)),
		requesterAvatarUrl: resolveRequesterAvatarUrl(deps, player, requesterId),
		sourceName: typeof current?.info.sourceName === 'string' ? current.info.sourceName : null,
		filters: player.filterState,
		updatedAt: Date.now()
	};
}

function cheapFingerprint(player: CustomPlayer): string {
	const current = nowPlayingTrack(player);
	const first = player.queue.tracks[0] as Track | undefined;
	const last = player.queue.tracks[player.queue.tracks.length - 1] as Track | undefined;
	return [
		current?.encoded ?? '',
		current?.info.uri ?? '',
		player.playing ? '1' : '0',
		player.paused ? '1' : '0',
		player.repeatMode,
		player.volume,
		player.queue.tracks.length,
		first?.encoded ?? '',
		last?.encoded ?? ''
	].join('§');
}

export function publishPlayerState(deps: LavalinkDeps, player: CustomPlayer, options: { immediate?: boolean; source: string }): void {
	const store = deps.redisStore;
	if (!store?.ready) return;
	if (isPlayerDestroying(player)) {
		deps.logger?.debug?.(`[playerState] skipped ${options.source} publish for destroying player (guild ${player.guildId})`);
		return;
	}

	const tracker = getPublishTracker(deps);
	const previous = tracker.get(player.guildId);
	const now = Date.now();
	const current = nowPlayingTrack(player);
	const positionMs = clampedPositionMs(player, current?.info.duration ?? 0, current?.info.isStream ?? false);
	const expectedPositionMs = previous ? previous.positionMs + (previous.advancing ? now - previous.at : 0) : positionMs;
	const positionJumped = previous !== undefined && Math.abs(positionMs - expectedPositionMs) >= POSITION_JUMP_THRESHOLD_MS;
	const fingerprint = cheapFingerprint(player);

	if (!options.immediate && !positionJumped && previous && previous.fingerprint === fingerprint && now - previous.at < IMMEDIATE_INTERVAL_MS)
		return;

	const payload = buildPlayerStatePayload(deps, player);
	tracker.set(player.guildId, {
		at: now,
		fingerprint,
		positionMs: payload.positionMs,
		advancing: payload.playing && !payload.paused && !payload.isStream
	});
	deps.logger?.debug?.(
		`[playerState] ${options.source} published (guild ${player.guildId}, playing=${payload.playing}, track=${payload.trackTitle ?? 'none'}, position=${payload.positionMs}/${payload.durationMs})`
	);
	store.publishRawPlayerState(player.guildId, wrapRedisMessage(lavalinkConfig(deps).redisSigning, playerStateChannel(player.guildId), payload));
}

export function publishPlayerEnded(deps: LavalinkDeps, player: CustomPlayer): void {
	const store = deps.redisStore;
	if (!store?.ready) return;

	const payload: PlayerStatePayload = { ...buildPlayerStatePayload(deps, player), ended: true };
	getPublishTracker(deps).delete(player.guildId);
	store.publishRawPlayerState(player.guildId, wrapRedisMessage(lavalinkConfig(deps).redisSigning, playerStateChannel(player.guildId), payload));
}

export function clearPlayerStateTracker(deps: LavalinkDeps, guildId: string): void {
	getPublishTracker(deps).delete(guildId);
}
