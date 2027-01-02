import { BoundedMap } from '@sirubot/utils/boundedMap';
import { chartSearchQuery, chartSongKey, pickChartTrack } from '@sirubot/utils/chartMatch';
import type { MusicChartEntry } from '@sirubot/utils/charts';
import type { Track } from 'lavalink-client';
import type { SearchNode } from './playlistPlayback.ts';

const MAX_CACHED_TRACKS = 1_000;
const CACHE_MS = 24 * 60 * 60_000;

/** crawler가 미리 찾아 둔 곡은 검색 없이 바로 풀고, 아직 못 찾은 곡만 검색해서 하루 동안 기억해요. */
export class ChartTrackResolver {
	private readonly found = new BoundedMap<string, { encoded: string; until: number }>(MAX_CACHED_TRACKS);

	public constructor(private readonly now: () => number = Date.now) {}

	public toSavedTrack(entry: MusicChartEntry) {
		return {
			track: { title: entry.title, url: chartSearchQuery(entry), source: 'youtube' },
			resolve: (node: SearchNode, requester: unknown) => this.resolve(entry, node, requester)
		};
	}

	private async resolve(entry: MusicChartEntry, node: SearchNode, requester: unknown): Promise<Track | undefined> {
		const key = chartSongKey(entry);
		const cached = this.found.get(key);
		const encoded = entry.encoded ?? (cached && cached.until > this.now() ? cached.encoded : undefined);
		if (encoded) {
			// 노드마다 플러그인 버전이 다르면 못 풀 수 있어서, 그때는 검색으로 넘어가요.
			const decoded = await node.decode.singleTrack(encoded, requester).catch(() => null);
			if (decoded) return decoded;
		}
		const { tracks } = await node.search({ query: chartSearchQuery(entry), source: 'ytsearch' }, requester);
		const track = pickChartTrack(entry, tracks);
		if (track?.encoded) this.found.set(key, { encoded: track.encoded, until: this.now() + CACHE_MS });
		return track;
	}
}
