import { createHash } from 'node:crypto';
import { emoji } from '@sirubot/utils';
import { UserError } from '@sapphire/framework';
import type { Player } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { ensureTrackUid } from '../../lavalink/queue/queueWrapper.ts';

export function queueVersion(player: Player): string {
	return createHash('sha256')
		.update(JSON.stringify(getUserQueuedTracks(player).map((track) => [track.info.identifier, track.info.uri, track.requester])))
		.digest('hex')
		.slice(0, 16);
}

// Pass a precomputed version when building many values: hashing walks the whole queue.
export function queueSelectionValue(player: Player, index: number, version = queueVersion(player)): string {
	return `${index + 1}.${version}`;
}

export function resolveQueueSelection(player: Player, value: string): number {
	const match = /^(\d+)\.([a-f0-9]{16})$/.exec(value);
	const position = match ? Number(match[1]) : 0;
	if (!match || match[2] !== queueVersion(player) || position < 1 || position > getUserQueuedTracks(player).length) {
		throw new UserError({
			identifier: 'queue_selection_changed',
			message: `${emoji('error')} 그사이 대기열이 바뀌었어요. 목록에서 곡을 다시 골라 주세요.`,
			context: { ephemeral: true }
		});
	}
	return position - 1;
}

/** Changing the queue waits for permission checks and its turn. The uid keeps the change on this track if the queue moves meanwhile. */
export function resolveQueueTrack(player: Player, value: string): { index: number; uid: string } {
	const index = resolveQueueSelection(player, value);
	return { index, uid: ensureTrackUid(getUserQueuedTracks(player)[index]!) };
}
