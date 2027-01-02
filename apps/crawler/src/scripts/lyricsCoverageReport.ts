import type { CrawlerLyrics } from '@sirubot/utils/crawlerContract';

export type CoverageKind = 'synced' | 'near' | 'plain' | 'none' | 'error';

export interface CoverageSample {
	track: string;
	source: string;
	kind: CoverageKind;
	ms: number;
	/** 제공처가 돌려준 곡. 사람이 맞는지 볼 때 써요. */
	matched?: string;
}

export function coverageKind(result: CrawlerLyrics | null): CoverageKind {
	if (!result) return 'none';
	if (!result.syncedLyrics) return 'plain';
	return result.timing === 'near' ? 'near' : 'synced';
}

export function percentile(values: number[], ratio: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.max(0, Math.ceil(sorted.length * ratio) - 1)] ?? 0;
}

export function summarizeCoverage(samples: CoverageSample[]) {
	const sources = [...new Set(samples.map((sample) => sample.source))];
	return sources.map((source) => {
		const mine = samples.filter((sample) => sample.source === source);
		const count = (kind: CoverageKind) => mine.filter((sample) => sample.kind === kind).length;
		const times = mine.map((sample) => sample.ms);
		return {
			source,
			synced: count('synced'),
			near: count('near'),
			plain: count('plain'),
			none: count('none'),
			error: count('error'),
			p50: percentile(times, 0.5),
			p95: percentile(times, 0.95)
		};
	});
}

/** 다른 곳에는 싱크 가사가 없고 그 제공처에만 있던 곡. 끌지 말지 정할 때 봐요. */
export function onlyFoundBy(samples: CoverageSample[], source: string, others: readonly string[]): string[] {
	const syncedBy = (name: string) =>
		new Set(samples.filter((sample) => sample.source === name && sample.kind === 'synced').map((sample) => sample.track));
	const elsewhere = others.filter((name) => name !== source).map(syncedBy);
	return [...syncedBy(source)].filter((track) => !elsewhere.some((tracks) => tracks.has(track)));
}
