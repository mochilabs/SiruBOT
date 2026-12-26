import type { Track, UnresolvedTrack } from 'lavalink-client';
import { trackKeys } from './relatedTrackHistory.ts';

const MAX_KEYS = 1_500;

/** 누가 어떤 곡을 신청했는지 기억해요. 재생 서버가 준 정보에는 신청자가 없어서, 곡을 다시 만들 때 여기서 되찾아요. */
export class RequesterMemory {
	private readonly requesters = new Map<string, Track['requester']>();

	public remember(track: Track | UnresolvedTrack): void {
		if (!track.requester) return;
		for (const key of trackKeys(track)) {
			this.requesters.delete(key);
			this.requesters.set(key, track.requester);
		}
		for (const oldest of this.requesters.keys()) {
			if (this.requesters.size <= MAX_KEYS) break;
			this.requesters.delete(oldest);
		}
	}

	public find(track: Track | UnresolvedTrack): Track['requester'] {
		return trackKeys(track)
			.map((key) => this.requesters.get(key))
			.find(Boolean);
	}
}
