import { setTimeout as sleep } from 'node:timers/promises';
import { chartSearchQuery, chartSongKey, pickChartTrack } from '@sirubot/utils/chartMatch';
import type { MusicChartEntry } from '@sirubot/utils/charts';
import type { Track } from 'lavalink-client';
import type { CacheStore } from '../../../lib/cacheStore.ts';
import type { SearchNode } from './playlistPlayback.ts';

const FOUND_SECONDS = 30 * 24 * 60 * 60;
const MISSING_SECONDS = 24 * 60 * 60;
const MISSING = '-';
/** 첫 다섯 곡은 바로 찾아 재생을 시작하고, 그 뒤로는 천천히 찾아요. 몰아서 검색하면 유튜브가 노드 IP의 응답을 끊어요. */
const SEARCH_BURST = 5;
const SEARCH_GAP_MS = 2_000;

export interface ChartTrackDeps {
	store: Pick<CacheStore, 'get' | 'set'>;
	logger: { warn(message: string): void };
	now?: () => number;
	wait?: (ms: number) => Promise<unknown>;
}

/** 차트 곡은 누가 틀 때 처음 한 번만 유튜브에서 찾고, 찾은 곡을 모든 서버가 같이 써요. */
export class ChartTrackResolver {
	private readonly now: () => number;
	private readonly wait: (ms: number) => Promise<unknown>;
	private readonly searching = new Map<string, Promise<string>>();
	/** 다음 검색을 해도 되는 시각이에요. 쉬는 동안 `SEARCH_BURST`번까지 몫이 쌓여요. */
	private nextSearchAt = -Infinity;

	public constructor(private readonly deps: ChartTrackDeps) {
		this.now = deps.now ?? Date.now;
		this.wait = deps.wait ?? sleep;
	}

	public toSavedTrack(entry: MusicChartEntry) {
		return {
			track: { title: entry.title, url: chartSearchQuery(entry), source: 'youtube' },
			resolve: (node: SearchNode, requester: unknown) => this.resolve(entry, node, requester)
		};
	}

	private async resolve(entry: MusicChartEntry, node: SearchNode, requester: unknown): Promise<Track | undefined> {
		const key = `sirubot:chart-track:v1:${chartSongKey(entry)}`;
		const saved = await this.deps.store.get(key).catch(() => null);
		if (saved === MISSING) return undefined;
		// 노드의 플러그인 버전이 바뀌면 저장한 곡을 못 풀 수 있어서, 그때는 다시 찾아요.
		const decoded = saved ? await node.decode.singleTrack(saved, requester).catch(() => null) : null;
		if (decoded) return decoded;

		const pending = this.searching.get(key) ?? this.search(key, entry, node).finally(() => this.searching.delete(key));
		this.searching.set(key, pending);
		const found = await pending;
		return found === MISSING ? undefined : ((await node.decode.singleTrack(found, requester)) ?? undefined);
	}

	private async search(key: string, entry: MusicChartEntry, node: SearchNode): Promise<string> {
		await this.takeTurn();
		const { tracks } = await node.search({ query: chartSearchQuery(entry), source: 'ytsearch' }, undefined);
		const found = pickChartTrack(entry, tracks)?.encoded ?? MISSING;
		await this.deps.store
			.set(key, found, found === MISSING ? MISSING_SECONDS : FOUND_SECONDS)
			.catch((error: unknown) => this.deps.logger.warn(`[chart] 찾은 곡을 저장하지 못했어요: ${String(error)}`));
		return found;
	}

	private async takeTurn(): Promise<void> {
		const now = this.now();
		const turn = Math.max(this.nextSearchAt, now - (SEARCH_BURST - 1) * SEARCH_GAP_MS);
		this.nextSearchAt = turn + SEARCH_GAP_MS;
		if (turn > now) await this.wait(turn - now);
	}
}
