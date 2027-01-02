import { setTimeout as sleep } from 'node:timers/promises';
import { chartSearchQuery, chartSongKey, pickChartTrack, type ChartSong } from '@sirubot/utils/chartMatch';
import type { YoutubeSearch } from './youtubeSearch.ts';

const SEARCH_GAP_MS = 3_000;
const MAX_FAILURES_IN_A_ROW = 3;
/** 지워지거나 막힌 영상이 계속 남지 않게 찾은 곡도 다시 찾아요. */
const FOUND_MS = 7 * 24 * 60 * 60_000;
const MISSING_MS = 24 * 60 * 60_000;

export interface TrackMatcherDeps {
	search: YoutubeSearch;
	logger: { info(message: string): void; warn(message: string): void };
	now?: () => number;
	gapMs?: number;
}

/** 차트 곡을 한 곡씩 천천히 유튜브에서 찾아 둬요. 이미 찾은 곡은 다시 찾지 않아요. */
export class TrackMatcher {
	private readonly matches = new Map<string, { encoded: string | null; until: number }>();
	private readonly now: () => number;
	private readonly abort = new AbortController();
	private wanted: ChartSong[] = [];
	private running: Promise<void> | null = null;

	public constructor(private readonly deps: TrackMatcherDeps) {
		this.now = deps.now ?? Date.now;
	}

	public encodedOf(song: ChartSong): string | undefined {
		return this.matches.get(chartSongKey(song))?.encoded ?? undefined;
	}

	/** 지금 차트에 있는 곡 전체를 받아요. 차트에서 빠진 곡은 잊어요. */
	public update(songs: readonly ChartSong[]): Promise<void> {
		this.wanted = [...songs];
		const keys = new Set(songs.map(chartSongKey));
		for (const key of this.matches.keys()) if (!keys.has(key)) this.matches.delete(key);
		return (this.running ??= this.run().finally(() => (this.running = null)));
	}

	public async stop(): Promise<void> {
		this.abort.abort();
		await this.running;
	}

	private next(): ChartSong | undefined {
		return this.wanted.find((song) => (this.matches.get(chartSongKey(song))?.until ?? 0) <= this.now());
	}

	private async run(): Promise<void> {
		let found = 0;
		let searched = 0;
		let failures = 0;
		for (let song = this.next(); song && !this.abort.signal.aborted; song = this.next()) {
			try {
				const encoded = pickChartTrack(song, await this.deps.search(chartSearchQuery(song)))?.encoded ?? null;
				this.matches.set(chartSongKey(song), { encoded, until: this.now() + (encoded ? FOUND_MS : MISSING_MS) });
				searched++;
				failures = 0;
				if (encoded) found++;
				else this.deps.logger.info(`맞는 유튜브 곡이 없어요: ${song.artist} - ${song.title}`);
			} catch (error) {
				if (++failures >= MAX_FAILURES_IN_A_ROW) {
					this.deps.logger.warn(`유튜브 검색이 이어서 실패해 다음 차트 갱신 때 다시 찾아요: ${String(error)}`);
					break;
				}
			}
			await sleep(this.deps.gapMs ?? SEARCH_GAP_MS, undefined, { signal: this.abort.signal }).catch(() => null);
		}
		if (searched > 0) this.deps.logger.info(`차트 곡 ${searched}곡 중 ${found}곡을 유튜브에서 찾아 뒀어요.`);
	}
}
