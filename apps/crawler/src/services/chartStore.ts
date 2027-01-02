import { MUSIC_CHART_SIZE, musicChartSchema, type MusicChart, type MusicChartEntry, type MusicChartId } from '@sirubot/utils/charts';
import type { ChartSource } from '../sources/types.ts';
import type { FetchHtml } from '../utils/fetchHtml.ts';
import type { ChartDb } from './chartDb.ts';

const RETRY_MS = 10 * 60_000;
export const MAX_AGE_MS = 24 * 60 * 60_000;
/** 페이지 모양이 바뀌면 일부 행만 읽히기도 해서, 빠진 곡이 많으면 실패로 봐요. */
const MIN_ENTRIES = MUSIC_CHART_SIZE * 0.9;

export interface ChartStoreDeps {
	sources: readonly ChartSource[];
	fetchHtml: FetchHtml;
	logger: { info(message: string): void; warn(message: string): void };
	refreshMs: number;
	db?: Pick<ChartDb, 'load' | 'save'> | null;
	now?: () => number;
}

export class ChartStore {
	private readonly charts = new Map<MusicChartId, MusicChart>();
	private readonly timers = new Map<MusicChartId, ReturnType<typeof setTimeout>>();
	private readonly now: () => number;
	private stopped = false;

	public constructor(private readonly deps: ChartStoreDeps) {
		this.now = deps.now ?? Date.now;
	}

	/** 저장한 차트부터 내주고, 다음 갱신 시각이 지난 차트만 사이트에서 다시 읽어요. */
	public async start(): Promise<void> {
		try {
			for (const chart of (await this.deps.db?.load()) ?? []) this.charts.set(chart.id, chart);
		} catch (error) {
			this.deps.logger.warn(`저장한 차트를 불러오지 못했어요: ${String(error)}`);
		}
		for (const source of this.deps.sources) {
			const saved = this.charts.get(source.id);
			this.schedule(source, saved ? Math.max(0, saved.fetchedAt + this.deps.refreshMs - this.now()) : 0);
		}
	}

	public stop(): void {
		this.stopped = true;
		for (const timer of this.timers.values()) clearTimeout(timer);
		this.timers.clear();
	}

	/** 마지막으로 성공한 차트예요. 하루가 넘으면 없는 것으로 봐요. */
	public get(id: MusicChartId): MusicChart | null {
		const chart = this.charts.get(id);
		return chart && this.now() - chart.fetchedAt <= MAX_AGE_MS ? chart : null;
	}

	public async refresh(source: ChartSource): Promise<boolean> {
		try {
			const entries = checkEntries(await source.fetch(this.deps.fetchHtml));
			const chart = musicChartSchema.parse({ id: source.id, fetchedAt: this.now(), entries });
			this.charts.set(source.id, chart);
			this.deps.logger.info(`${source.id} 차트 ${entries.length}곡을 읽었어요.`);
			await this.deps.db
				?.save(chart)
				.catch((error: unknown) => this.deps.logger.warn(`${source.id} 차트를 저장하지 못했어요: ${String(error)}`));
			return true;
		} catch (error) {
			this.deps.logger.warn(`${source.id} 차트를 읽지 못해 마지막 차트를 유지해요: ${error instanceof Error ? error.message : String(error)}`);
			return false;
		}
	}

	private async run(source: ChartSource): Promise<void> {
		const ok = await this.refresh(source);
		this.schedule(source, ok ? this.deps.refreshMs : RETRY_MS);
	}

	private schedule(source: ChartSource, delayMs: number): void {
		if (this.stopped) return;
		this.timers.set(
			source.id,
			setTimeout(() => void this.run(source), delayMs)
		);
	}
}

function checkEntries(entries: MusicChartEntry[]): MusicChartEntry[] {
	const byRank = new Map<number, MusicChartEntry>();
	for (const entry of entries) {
		if (Number.isInteger(entry.rank) && entry.rank >= 1 && entry.rank <= MUSIC_CHART_SIZE && entry.title && entry.artist)
			byRank.set(entry.rank, entry);
	}
	if (byRank.size < MIN_ENTRIES) throw new Error(`${byRank.size}곡만 읽혔어요. 페이지 모양이 바뀌었을 수 있어요.`);
	return [...byRank.values()].sort((a, b) => a.rank - b.rank);
}
