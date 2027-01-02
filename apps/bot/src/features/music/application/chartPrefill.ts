import { MUSIC_CHART_IDS, type MusicChart, type MusicChartEntry, type MusicChartId } from '@sirubot/utils/charts';
import { chartSongKey } from '@sirubot/utils/chartMatch';
import type { CacheStore } from '../../../lib/cacheStore.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';
import type { ChartTracks } from './chartTracks.ts';
import type { SearchNode } from './playlistPlayback.ts';

/** 음악을 트는 노드와 같은 IP로 검색해요. 몰아서 검색하면 유튜브가 응답을 끊으니 이 간격을 줄이지 마세요. */
const TICK_MS = 60_000;
/** 모든 봇 프로세스를 합쳐 이 간격에 한 곡만 찾아요. 타이머가 조금 일찍 돌아도 건너뛰지 않게 살짝 짧아요. */
const TURN_SECONDS = 55;
const REST_SECONDS = { full: 30 * 60, failed: 60 * 60 };
const CHART_TTL_MS = 60 * 60_000;
const LOCK_KEY = 'sirubot:chart-prefill';

export interface ChartPrefillDeps {
	store: Pick<CacheStore, 'isReady' | 'claim' | 'set'>;
	tracks: Pick<ChartTracks, 'missingFrom' | 'warm'>;
	fetchChart: ((id: MusicChartId) => Promise<MusicChart>) | null;
	getNode(): SearchNode | undefined;
	logger: { warn(message: string): void };
	now?: () => number;
}

/** 차트 곡의 영상을 아주 천천히 미리 찾아 둬요. 그래야 차트를 틀 때 길이와 그림이 처음부터 보여요. */
export class ChartPrefill implements Stoppable {
	public readonly name = '차트 미리 찾기';
	private readonly now: () => number;
	private timer: ReturnType<typeof setInterval> | null = null;
	private running: Promise<void> | null = null;
	private songs: { at: number; entries: MusicChartEntry[] } | null = null;

	public constructor(private readonly deps: ChartPrefillDeps) {
		this.now = deps.now ?? Date.now;
	}

	public start(): void {
		if (!this.deps.fetchChart || this.timer) return;
		this.timer = setInterval(() => {
			this.running ??= this.tick()
				.catch((error: unknown) => this.deps.logger.warn(`[chart] 미리 찾기 실패: ${String(error)}`))
				.finally(() => (this.running = null));
		}, TICK_MS);
		this.timer.unref();
	}

	public async stop(): Promise<void> {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
		await this.running;
	}

	public async tick(): Promise<void> {
		const { store, tracks } = this.deps;
		// Redis가 없으면 다른 프로세스와 차례를 나눌 수 없어서 쉬어요.
		if (!store.isReady() || !(await store.claim(LOCK_KEY, TURN_SECONDS))) return;
		const node = this.deps.getNode();
		if (!node) return;
		const songs = await this.chartSongs();
		// 차트를 하나도 못 받은 것과 다 찾은 것은 달라요. 다음 차례에 다시 받아요.
		if (songs.length === 0) return;
		const [next] = await tracks.missingFrom(songs);
		if (!next) return store.set(LOCK_KEY, 'full', REST_SECONDS.full);
		try {
			await tracks.warm(next, node);
		} catch (error) {
			this.deps.logger.warn(`[chart] 유튜브 검색이 실패해 한 시간 동안 미리 찾지 않아요: ${String(error)}`);
			await store.set(LOCK_KEY, 'failed', REST_SECONDS.failed);
		}
	}

	private async chartSongs(): Promise<MusicChartEntry[]> {
		if (this.songs && this.now() - this.songs.at < CHART_TTL_MS) return this.songs.entries;
		const charts = await Promise.allSettled(MUSIC_CHART_IDS.map((id) => this.deps.fetchChart!(id)));
		const byKey = new Map<string, MusicChartEntry>();
		for (const chart of charts) {
			if (chart.status === 'rejected') continue;
			for (const entry of chart.value.entries) if (!byKey.has(chartSongKey(entry))) byKey.set(chartSongKey(entry), entry);
		}
		const entries = [...byKey.values()];
		if (charts.every(({ status }) => status === 'fulfilled')) this.songs = { at: this.now(), entries };
		return entries;
	}
}
