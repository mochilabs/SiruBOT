import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanLyricsTerms, lyricsTrackCacheKey } from '@sirubot/utils/lyricsQuery';
import { fetchLyrics, parseLyricsfileWords } from './lyrics.ts';
import { fetchNeteaseLyrics } from './neteaseLyrics.ts';

vi.mock('./neteaseLyrics.ts', () => ({ fetchNeteaseLyrics: vi.fn().mockResolvedValue(null) }));

afterEach(() => {
	vi.unstubAllGlobals();
	vi.mocked(fetchNeteaseLyrics).mockReset().mockResolvedValue(null);
});

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), { status });
}

const LYRICSFILE = `version: '1.0'
lines:
- text: 우-우
  start_ms: 2290
  end_ms: 6580
  words:
  - text: 우-
    start_ms: 2290
  - text: 우
    start_ms: 2698
- text: 간주
  start_ms: 7000
`;

describe('cleanLyricsTerms', () => {
	it('strips Hangul and fullwidth bracket labels like 【공식】', () => {
		expect(cleanLyricsTerms({ title: '【공식】 Ditto (뮤직비디오)', artist: 'NewJeans', sourceName: 'youtube' }).track).toBe('Ditto');
	});

	it('strips MV label, quotes and artist prefix from a YouTube title', () => {
		expect(cleanLyricsTerms({ title: "IVE (아이브) 'LOVE DIVE' MV", artist: 'IVE', sourceName: 'youtube' })).toEqual({
			track: 'LOVE DIVE',
			artist: 'IVE'
		});
	});

	it('splits "artist - title" and removes bracketed upload labels', () => {
		expect(cleanLyricsTerms({ title: 'NewJeans - Ditto (Official Music Video)', artist: 'HYBE LABELS', sourceName: 'youtube' })).toEqual({
			track: 'Ditto',
			artist: 'NewJeans'
		});
		expect(cleanLyricsTerms({ title: '밤편지 [가사/Lyrics]', artist: '아이유', sourceName: 'youtube' }).track).toBe('밤편지');
	});

	it('keeps version markers and unrelated parentheses', () => {
		expect(cleanLyricsTerms({ title: 'Song (Inst.)', artist: 'X Artist', sourceName: 'spotify' }).track).toBe('Song (Inst.)');
		expect(cleanLyricsTerms({ title: 'Hype Boy (feat. Someone)', artist: 'NewJeans', sourceName: 'spotify' }).track).toBe(
			'Hype Boy (feat. Someone)'
		);
	});

	it('does not eat the whole title when it equals the artist', () => {
		expect(cleanLyricsTerms({ title: 'IVE', artist: 'IVE', sourceName: 'spotify' }).track).toBe('IVE');
	});
});

describe('parseLyricsfileWords', () => {
	it('extracts per-line words with start_ms', () => {
		const lines = parseLyricsfileWords(LYRICSFILE)!;
		expect(lines).toHaveLength(2);
		expect(lines[0]).toEqual({
			startMs: 2290,
			text: '우-우',
			endMs: 6580,
			words: [
				{ startMs: 2290, text: '우-' },
				{ startMs: 2698, text: '우' }
			]
		});
		expect(lines[1]!.words).toBeUndefined();
	});

	it('returns null when there are no words, the YAML is broken or missing', () => {
		expect(parseLyricsfileWords('lines:\n- text: a\n  start_ms: 1\n')).toBeNull();
		expect(parseLyricsfileWords('{{{ nope')).toBeNull();
		expect(parseLyricsfileWords(null)).toBeNull();
	});
});

describe('lyricsTrackCacheKey', () => {
	const query = { title: 'Ditto', artist: 'NewJeans', durationMs: 186_000 };

	it('adds the video id only when present', () => {
		expect(lyricsTrackCacheKey({ ...query, videoId: 'dQw4w9WgXcQ' })).toBe(`${lyricsTrackCacheKey(query)}|dQw4w9WgXcQ|c3`);
	});

	it.each(['Ditto (250 Remix)', 'Ditto (Live Video)', 'Ditto - Live'])('keeps %s apart from the original', (title) => {
		expect(lyricsTrackCacheKey({ ...query, title })).not.toBe(lyricsTrackCacheKey(query));
	});
});

describe('fetchLyrics (q search, existing behavior)', () => {
	it('returns the first result with the legacy fields', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([{ trackName: 'A', artistName: 'B', plainLyrics: 'x', syncedLyrics: null }])));
		await expect(fetchLyrics('A (live)')).resolves.toMatchObject({
			trackName: 'A',
			artistName: 'B',
			plainLyrics: 'x',
			syncedLyrics: null,
			matchKind: 'query'
		});
	});

	it('prefers a netease synced result over an LRCLIB plain-only result', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([{ trackName: 'A', artistName: 'B', plainLyrics: 'x', syncedLyrics: null }])));
		vi.mocked(fetchNeteaseLyrics).mockResolvedValue({
			trackName: 'A',
			artistName: 'B',
			plainLyrics: 'a\nb',
			syncedLyrics: '[00:01.00]a\n[00:03.00]b',
			matchKind: 'netease'
		});
		await expect(fetchLyrics('A (live)')).resolves.toMatchObject({ matchKind: 'netease', syncedLyrics: '[00:01.00]a\n[00:03.00]b' });
	});

	it('returns the LRCLIB result unchanged when it already has synced lyrics', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([{ trackName: 'A', artistName: 'B', syncedLyrics: '[00:01.00]x' }])));
		await expect(fetchLyrics('A (live)')).resolves.toMatchObject({ matchKind: 'query' });
		expect(fetchNeteaseLyrics).not.toHaveBeenCalled();
	});

	it('still answers from Netease when LRCLIB is down', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
		vi.mocked(fetchNeteaseLyrics).mockResolvedValue({ trackName: 'A', artistName: 'B', plainLyrics: 'a', syncedLyrics: '[00:01.00]a' });
		await expect(fetchLyrics('A')).resolves.toMatchObject({ syncedLyrics: '[00:01.00]a' });
	});

	it('marks a miss as incomplete when a provider did not answer', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
		await expect(fetchLyrics('A')).rejects.toMatchObject({ name: 'LyricsNotFoundError', complete: false });
	});
});
