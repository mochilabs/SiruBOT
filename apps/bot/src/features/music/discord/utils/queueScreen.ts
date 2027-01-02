import type { Player } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { queueEmpty, queueList } from '../views/queue.ts';

/** 대기열을 보여 주는 화면은 모두 여기로 모여서, 빈 대기열도 같은 모양으로 보여요. */
export function queueScreen(player: Player | undefined, options: { ownerId: string; page?: number; feedback?: string }) {
	const { ownerId, page = 1, feedback } = options;
	if (!player || getUserQueuedTracks(player).length === 0) {
		return queueEmpty({ ownerId, canRecommend: Boolean(player?.queue.current), feedback });
	}
	return queueList({ player, page, ownerId, feedback });
}
