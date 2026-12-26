import type { Track } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { nowPlayingTrack } from '../../lavalink/player/nowPlaying.ts';
import { TTS_CLIP_REQUESTER_ID } from '../../lavalink/requester.ts';
import { clampQueuePage } from './queueViewId.ts';

/** 고정 패널에서 한 번에 보여주는 곡 수예요. */
export const PANEL_QUEUE_PAGE_SIZE = 5;

export interface QueuedEntry {
	track: Track;
	/** 낭독까지 센 대기열 자리예요. 고른 곡을 찾을 때 써요. */
	index: number;
}

export const upNextEntries = (player: CustomPlayer): QueuedEntry[] =>
	getUserQueuedTracks(player)
		.map((track, index) => ({ track, index }))
		.filter(({ track }) => (track.requester as { id?: string } | undefined)?.id !== TTS_CLIP_REQUESTER_ID);

export function panelQueuePages(player: CustomPlayer, total = upNextEntries(player).length): { page: number; pages: number } {
	const pages = Math.max(1, Math.ceil(total / PANEL_QUEUE_PAGE_SIZE));
	const held = player.panelQueuePage;
	const sameTrack = held?.trackIdentifier === nowPlayingTrack(player)?.info.identifier;
	return { page: clampQueuePage(held && sameTrack ? held.page : 1, pages), pages };
}

export function turnPanelQueue(player: CustomPlayer, page: number): void {
	player.panelQueuePage = { page, trackIdentifier: nowPlayingTrack(player)?.info.identifier };
}
