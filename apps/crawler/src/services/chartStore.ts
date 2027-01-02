import { MUSIC_CHART_SIZE, musicChartSchema, type MusicChart, type MusicChartEntry, type MusicChartId } from '@sirubot/utils/charts';
import type { ChartSource } from '../sources/types.ts';
import type { FetchHtml } from '../utils/fetchHtml.ts';

const RETRY_MS = 10 * 60_000;
export const MAX_AGE_MS = 24 * 60 * 60_000;
/** 페이지 모양이 바뀌면 일부 행만 읽히기도 해서, 빠진 곡이 많으면 실패로 봐요. */
const MIN_ENTRIES = MUSIC_CHART_SIZE * 0.9;

export interface ChartStoreDeps {
	sources: readonly ChartSource[];
	fetchHtml: FetchHtml;
	logger: { info(message: string): void; warn(message: string): void };
	refreshMs: number;
	onRefreshed?: () => void;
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

	public start(): void {
		for (const source of this.deps.sources) void this.run(source);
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

	/** `sources`에 적힌 순서예요. 곡을 미리 찾을 때 앞의 차트부터 준비돼요. */
	public allEntries(): MusicChartEntry[] {
		return this.deps.sources.flatMap(({ id }) => this.charts.get(id)?.entries ?? []);
	}

	public async refresh(source: ChartSource): Promise<boolean> {
		try {
			const entries = checkEntries(await source.fetch(this.deps.fetchHtml));
			this.charts.set(source.id, musicChartSchema.parse({ id: source.id, fetchedAt: this.now(), entries }));
			this.deps.logger.info(`${source.id} 차트 ${entries.length}곡을 읽었어요.`);
			this.deps.onRefreshed?.();
			return true;
		} catch (error) {
			this.deps.logger.warn(`${source.id} 차트를 읽지 못해 마지막 차트를 유지해요: ${error instanceof Error ? error.message : String(error)}`);
			return false;
		}
	}

	private async run(source: ChartSource): Promise<void> {
		const ok = await this.refresh(source);
		if (this.stopped) return;
		this.timers.set(
			source.id,
			setTimeout(() => void this.run(source), ok ? this.deps.refreshMs : RETRY_MS)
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
