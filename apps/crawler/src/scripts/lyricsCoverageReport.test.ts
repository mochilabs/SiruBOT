import { describe, expect, it } from 'vitest';
import { coverageKind, onlyFoundBy, percentile, summarizeCoverage, type CoverageSample } from './lyricsCoverageReport.ts';

const sample = (track: string, source: string, kind: CoverageSample['kind'], ms = 100): CoverageSample => ({ track, source, kind, ms });

describe('lyrics coverage report', () => {
	it('counts each kind and the response times per source', () => {
		const rows = summarizeCoverage([
			sample('a', 'lrclib', 'synced', 100),
			sample('b', 'lrclib', 'none', 300),
			sample('a', 'netease', 'error', 50)
		]);
		expect(rows[0]).toMatchObject({ source: 'lrclib', synced: 1, none: 1, p50: 100, p95: 300 });
		expect(rows[1]).toMatchObject({ source: 'netease', error: 1 });
	});

	it('lists the tracks only one source has', () => {
		const samples = [
			sample('a', 'lrclib', 'synced'),
			sample('a', 'lrcmux', 'synced'),
			sample('b', 'lrcmux', 'synced'),
			sample('b', 'lrclib', 'plain')
		];
		expect(onlyFoundBy(samples, 'lrcmux', ['lrclib', 'lrcmux'])).toEqual(['b']);
	});

	it('classifies a result by what the screen can use', () => {
		const lyrics = { trackName: 'a', artistName: 'b', plainLyrics: 'x', syncedLyrics: '[00:01.00]x' };
		expect(coverageKind({ ...lyrics, timing: 'exact' })).toBe('synced');
		expect(coverageKind({ ...lyrics, timing: 'near' })).toBe('near');
		expect(coverageKind({ ...lyrics, syncedLyrics: null })).toBe('plain');
		expect(coverageKind(null)).toBe('none');
		expect(percentile([], 0.95)).toBe(0);
	});
});
