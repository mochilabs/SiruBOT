import type { Track, UnresolvedTrack } from 'lavalink-client';
import { isYouTubeSource } from '@sirubot/utils';
import { normalizeArtist, normalizeIsrc, normalizeTitle } from '@sirubot/utils/trackIdentity';
import { z } from 'zod';

const savedHistorySchema = z.array(z.string());

export function trackKeys(track: Track | UnresolvedTrack): string[] {
	const info = track.info;
	const keys: string[] = [];
	if (info.identifier) {
		const source = isYouTubeSource(info.sourceName) ? 'youtube' : (info.sourceName ?? '');
		keys.push(JSON.stringify(['id', source, info.identifier]));
	}
	const isrc = normalizeIsrc(info.isrc);
	if (isrc) keys.push(JSON.stringify(['isrc', isrc]));
	if (info.title && info.author && info.duration && info.duration > 0) {
		// Session wire format stays ['recording', author, title, sec] so saved sessions still restore.
		const title = normalizeTitle(info.title);
		const author = normalizeArtist(info.author);
		if (title && author) keys.push(JSON.stringify(['recording', author, title, Math.round(info.duration / 1000)]));
	}
	return keys;
}

/** Session history is independent of the queue's bounded back-navigation history. */
export class RelatedTrackHistory {
	private static readonly MAX_KEYS = 600;
	private readonly played = new Set<string>();

	public remember(track: Track | UnresolvedTrack): void {
		for (const key of trackKeys(track)) {
			this.played.delete(key);
			this.played.add(key);
		}
		while (this.played.size > RelatedTrackHistory.MAX_KEYS) {
			const oldest = this.played.values().next().value;
			if (oldest === undefined) break;
			this.played.delete(oldest);
		}
	}

	public has(track: Track | UnresolvedTrack): boolean {
		return trackKeys(track).some((key) => this.played.has(key));
	}

	public restore(value: unknown): void {
		const result = savedHistorySchema.safeParse(value);
		if (!result.success) return;
		for (const key of result.data.slice(-RelatedTrackHistory.MAX_KEYS)) {
			this.played.add(key);
		}
	}

	public toJSON(): string[] {
		return [...this.played];
	}
}
