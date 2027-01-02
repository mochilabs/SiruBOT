import type { Track, UnresolvedTrack } from 'lavalink-client';
import { AppError } from '../../../lib/appError.ts';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { getTrackUid } from '../lavalink/queue/queueWrapper.ts';
import { requesterIdOf } from '../lavalink/requester.ts';
import { MUSIC_ACCESS_MESSAGES, type MusicAccess } from './access.ts';
import type { Actor } from './actor.ts';
import { createQueueLock, type QueueLock } from './queueLock.ts';

type QueueTrack = Track | UnresolvedTrack;

export interface QueueControlDeps {
	access: MusicAccess;
	getPlayer(guildId: string): CustomPlayer | undefined;
	getUserQueuedTracks(player: CustomPlayer): QueueTrack[];
	removeStaleRelatedTracks(player: CustomPlayer): Promise<unknown>;
	preloadUpcoming(player: CustomPlayer): Promise<unknown>;
	publishState(player: CustomPlayer, source: string): void;
	lock?: QueueLock;
	consumedHeadCount?(player: CustomPlayer): number;
}

export interface QueueMutationOptions {
	source?: string;
}

/** With a uid the track is found by identity, so a queue that moved on since the caller saw it cannot hit another track. */
export interface QueueTrackOptions extends QueueMutationOptions {
	uid?: string;
}

export interface QueueMoveOptions extends QueueTrackOptions {
	toUid?: string;
}

export const QUEUE_CHANGED_MESSAGE = '대기열이 바뀌었어요. 목록을 확인하고 다시 시도해 주세요.';

function queueChanged(): AppError {
	return new AppError('conflict', QUEUE_CHANGED_MESSAGE, { ephemeral: true });
}

function resolveIndex(tracks: QueueTrack[], index: number, uid: string | undefined): number {
	if (uid === undefined) return index;
	const found = tracks.findIndex((track) => getTrackUid(track) === uid);
	if (found < 0) throw queueChanged();
	return found;
}

/** `playing`은 그사이 재생이 시작된 곡, `gone`은 이미 지나갔거나 빠진 곡이에요. */
export type OwnTrackOutcome = 'changed' | 'playing' | 'gone';

export interface QueueControlService {
	shuffle(actor: Actor, options?: QueueMutationOptions): Promise<{ count: number }>;
	undoShuffle(actor: Actor, options?: QueueMutationOptions): Promise<{ count: number }>;
	canUndoShuffle(guildId: string): boolean;
	clear(actor: Actor, options?: QueueMutationOptions): Promise<{ count: number }>;
	/** 자기 곡은 DJ가 아니어도 뺄 수 있어요. */
	removeByRequester(actor: Actor, requesterId: string, options?: QueueMutationOptions): Promise<{ count: number }>;
	remove(actor: Actor, index: number, options?: QueueTrackOptions): Promise<{ track: QueueTrack; position: number }>;
	move(actor: Actor, from: number, to: number, options?: QueueMoveOptions): Promise<{ track: QueueTrack; from: number; to: number }>;
	/** 자기가 넣은 곡은 DJ가 아니어도 빼거나 바꿀 수 있어요. */
	withdrawOwn(actor: Actor, uid: string): Promise<OwnTrackOutcome>;
	/** 이미 재생 중이면 바로 다음 자리에 넣고 `playing`을 돌려줘요. */
	replaceOwn(actor: Actor, uid: string, replacement: QueueTrack): Promise<OwnTrackOutcome>;
}

export function createQueueControl(deps: QueueControlDeps): QueueControlService {
	const lock = deps.lock ?? createQueueLock();
	const lastShuffleOrder = new Map<string, QueueTrack[]>();

	function requirePlayer(guildId: string): CustomPlayer {
		const player = deps.getPlayer(guildId);
		if (!player) throw new AppError('not_found', MUSIC_ACCESS_MESSAGES.noSong(), { ephemeral: true });
		return player;
	}

	function finishMutation(player: CustomPlayer, source?: string): void {
		void deps.preloadUpcoming(player).catch(() => null);
		if (source) deps.publishState(player, source);
	}

	function editOwnTrack(actor: Actor, uid: string, edit: (player: CustomPlayer, rawIndex: number | 'playing') => Promise<void>) {
		return lock(actor.guildId, async (): Promise<OwnTrackOutcome> => {
			await deps.access.authorize(actor, { dj: false });
			const player = deps.getPlayer(actor.guildId);
			if (!player) return 'gone';
			const isOwn = (track: QueueTrack | null) =>
				track !== null && getTrackUid(track) === uid && (track.requester as { id?: unknown } | undefined)?.id === actor.userId;
			const rawIndex = player.queue.tracks.findIndex(isOwn);
			const playing = rawIndex < 0 && isOwn(player.queue.current);
			if (rawIndex < 0 && !playing) return 'gone';
			await edit(player, playing ? 'playing' : rawIndex);
			finishMutation(player, 'added-track');
			return playing ? 'playing' : 'changed';
		});
	}

	return {
		withdrawOwn: (actor, uid) =>
			editOwnTrack(actor, uid, async (player, rawIndex) => {
				if (rawIndex !== 'playing') await player.queue.splice(rawIndex, 1);
			}),

		replaceOwn: (actor, uid, replacement) =>
			editOwnTrack(actor, uid, async (player, rawIndex) => {
				if (rawIndex === 'playing') await player.queue.splice(0, 0, replacement);
				else await player.queue.splice(rawIndex, 1, replacement);
			}),

		async shuffle(actor, options) {
			await deps.access.authorize(actor);
			return lock(actor.guildId, async () => {
				const player = requirePlayer(actor.guildId);
				const userTracks = deps.getUserQueuedTracks(player);
				if (userTracks.length === 0) {
					throw new AppError('not_found', '대기열이 비어 있어요.', { ephemeral: true });
				}
				if (userTracks.length < 2) {
					throw new AppError('invalid_input', '셔플할 곡이 2곡 이상 필요해요.', { ephemeral: true });
				}
				await deps.removeStaleRelatedTracks(player);
				lastShuffleOrder.set(actor.guildId, [...deps.getUserQueuedTracks(player)]);
				await player.queue.shuffle();
				finishMutation(player, options?.source);
				return { count: deps.getUserQueuedTracks(player).length };
			});
		},

		canUndoShuffle(guildId) {
			return (lastShuffleOrder.get(guildId)?.length ?? 0) > 0;
		},

		async undoShuffle(actor, options) {
			await deps.access.authorize(actor);
			return lock(actor.guildId, async () => {
				const player = requirePlayer(actor.guildId);
				const saved = lastShuffleOrder.get(actor.guildId);
				if (!saved || saved.length === 0) {
					throw new AppError('not_found', '되돌릴 셔플 기록이 없어요.', { ephemeral: true });
				}
				const current = deps.getUserQueuedTracks(player);
				if (current.length === 0) {
					lastShuffleOrder.delete(actor.guildId);
					throw new AppError('not_found', '대기열이 비어 있어요.', { ephemeral: true });
				}
				const remaining = new Set(current);
				const restored: QueueTrack[] = [];
				for (const track of saved) {
					if (remaining.delete(track)) restored.push(track);
				}
				for (const extra of remaining) restored.push(extra);
				for (const track of current) {
					const rawIndex = player.queue.tracks.indexOf(track);
					if (rawIndex >= 0) await player.queue.splice(rawIndex, 1);
				}
				for (const track of restored) {
					await player.queue.splice(player.queue.tracks.length, 0, track);
				}
				lastShuffleOrder.delete(actor.guildId);
				finishMutation(player, options?.source);
				return { count: restored.length };
			});
		},

		async clear(actor, options) {
			await deps.access.authorize(actor);
			return lock(actor.guildId, async () => {
				const player = requirePlayer(actor.guildId);
				const userTracks = deps.getUserQueuedTracks(player);
				if (userTracks.length === 0) {
					throw new AppError('not_found', '대기열이 비어 있어요.', { ephemeral: true });
				}
				// Pre-added related tracks may be interleaved, so remove by identity instead of a leading slice.
				for (const track of userTracks) {
					const rawIndex = player.queue.tracks.indexOf(track);
					if (rawIndex >= 0) await player.queue.splice(rawIndex, 1);
				}
				finishMutation(player, options?.source);
				return { count: userTracks.length };
			});
		},

		async removeByRequester(actor, requesterId, options) {
			await deps.access.authorize(actor, requesterId === actor.userId ? { dj: false } : {});
			return lock(actor.guildId, async () => {
				const player = requirePlayer(actor.guildId);
				const theirs = deps.getUserQueuedTracks(player).filter((track) => requesterIdOf(track as Track) === requesterId);
				if (theirs.length === 0) {
					throw new AppError('not_found', '대기열에 뺄 곡이 없어요.', { ephemeral: true });
				}
				for (const track of theirs) {
					const rawIndex = player.queue.tracks.indexOf(track);
					if (rawIndex >= 0) await player.queue.splice(rawIndex, 1);
				}
				finishMutation(player, options?.source);
				return { count: theirs.length };
			});
		},

		async remove(actor, requestedIndex, options) {
			await deps.access.authorize(actor);
			return lock(actor.guildId, async () => {
				const player = requirePlayer(actor.guildId);
				const userTracks = deps.getUserQueuedTracks(player);
				const index = resolveIndex(userTracks, requestedIndex, options?.uid);
				if (!Number.isInteger(index) || index < 0 || index >= userTracks.length) {
					throw new AppError('not_found', '그 곡은 이제 대기열에 없어요. 목록을 확인하고 다시 시도해 주세요.', { ephemeral: true });
				}
				const targetTrack = userTracks[index];
				const rawIndex = targetTrack ? player.queue.tracks.indexOf(targetTrack) : -1;
				if (!targetTrack || rawIndex < 0) {
					throw new AppError('not_found', '그 곡은 이제 대기열에 없어요. 목록을 확인하고 다시 시도해 주세요.', { ephemeral: true });
				}
				const removed = await player.queue.splice(rawIndex, 1);
				const removedTrack = (Array.isArray(removed) ? removed[0] : removed) ?? targetTrack;
				finishMutation(player, options?.source);
				return { track: removedTrack, position: index + 1 };
			});
		},

		async move(actor, requestedFrom, requestedTo, options) {
			await deps.access.authorize(actor);
			return lock(actor.guildId, async () => {
				const player = requirePlayer(actor.guildId);
				const userTracks = deps.getUserQueuedTracks(player);
				const from = resolveIndex(userTracks, requestedFrom, options?.uid);
				const to = resolveIndex(userTracks, requestedTo, options?.toUid);
				if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= userTracks.length || to >= userTracks.length) {
					throw new AppError('not_found', '그 곡은 이제 대기열에 없어요. 목록을 확인하고 다시 시도해 주세요.', { ephemeral: true });
				}
				if (from === to) {
					throw new AppError('invalid_input', '같은 위치로는 이동할 수 없어요.', { ephemeral: true });
				}
				if (from < to !== requestedFrom < requestedTo) throw queueChanged();
				if (to === 0) await deps.access.authorize(actor, { playNext: true });
				const headIsUserTrack = userTracks[0] === player.queue.tracks[0];
				const target = Math.max(to, headIsUserTrack ? (deps.consumedHeadCount?.(player) ?? 0) : 0);
				const fromTrack = userTracks[from];
				if (from === target && fromTrack) return { track: fromTrack, from: from + 1, to: target + 1 };
				const toTrack = userTracks[target];
				const fromRawIndex = fromTrack ? player.queue.tracks.indexOf(fromTrack) : -1;
				if (!fromTrack || fromRawIndex < 0) {
					throw new AppError('not_found', '그 곡은 이제 대기열에 없어요. 목록을 확인하고 다시 시도해 주세요.', { ephemeral: true });
				}
				const removed = await player.queue.splice(fromRawIndex, 1);
				const track = (Array.isArray(removed) ? removed[0] : removed) ?? fromTrack;
				const toRawIndex = toTrack ? player.queue.tracks.indexOf(toTrack) : -1;
				const targetIndex = toRawIndex >= 0 ? (from < target ? toRawIndex + 1 : toRawIndex) : player.queue.tracks.length;
				await player.queue.splice(targetIndex, 0, track);
				finishMutation(player, options?.source);
				return { track, from: from + 1, to: target + 1 };
			});
		}
	};
}
