import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchNeteaseLyrics, fetchNeteaseLyricsForTrack } from './neteaseLyrics.ts';

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), { status });
}

function song(id: number, name: string, artist: string, dt?: number) {
	return { id, name, ar: [{ name: artist }], dt };
}

const LRC = `[00:00.100]Ditto - NewJeans (뉴진스)\n[00:00.100]词：Ylva Dimberg/Hyu-il Cho\n[00:04.073]Woo woo woo woo ooh\n[00:09.813]Woo woo woo woo\n[00:13.982]Stay in the middle\n[00:15.774]Like you a little`;

afterEach(() => vi.unstubAllGlobals());

describe('fetchNeteaseLyricsForTrack', () => {
	const wanted = { rawTitle: 'Ditto', track: 'Ditto', artist: 'NewJeans', durationMs: 186_000 };

	it('finds a same-artist same-title song and returns synced lyrics', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(json({ result: { songs: [song(1, 'Ditto (Remix)', 'Other'), song(2, 'Ditto', 'NewJeans', 185572)] } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: LRC } }))
		);
		const result = await fetchNeteaseLyricsForTrack(wanted);
		expect(result).toMatchObject({ matchKind: 'netease', trackName: 'Ditto', artistName: 'NewJeans' });
		expect(result!.syncedLyrics).not.toContain('Ditto - NewJeans');
		expect(result!.syncedLyrics).not.toContain('词：');
		expect(result!.syncedLyrics).toContain('[00:04.073]Woo woo woo woo ooh');
	});

	it('타임스탬프가 없는 가사는 제목 줄을 빼고 평문으로 돌려줘요', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(json({ result: { songs: [song(2, 'Ditto', 'NewJeans', 185572)] } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: 'Ditto - NewJeans (뉴진스)\n\nWoo woo woo\nSay hello' } }))
		);
		const result = await fetchNeteaseLyricsForTrack(wanted);
		expect(result).toMatchObject({ syncedLyrics: null, plainLyrics: 'Woo woo woo\nSay hello' });
	});

	it('prefers the duration-matching candidate over same-track remixes', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(
					json({
						result: {
							songs: [song(1, 'Ditto', 'NewJeans', 196545), song(2, 'Ditto', 'NewJeans', 185572)]
						}
					})
				)
				.mockResolvedValueOnce(json({ lrc: { lyric: LRC } }))
		);
		const result = await fetchNeteaseLyricsForTrack(wanted);
		expect(result?.durationSec).toBe(186);
		expect(vi.mocked(fetch).mock.calls[1]![0]).toContain('id=2');
	});

	it('곡보다 긴 가사는 건너뛰고 다음 후보를 써요', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(json({ result: { songs: [song(1, 'Ditto', 'NewJeans', 186_000), song(2, 'Ditto', 'NewJeans', 185_000)] } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: `${LRC}\n[05:29.110]Too late` } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: LRC } }))
		);
		await expect(fetchNeteaseLyricsForTrack(wanted)).resolves.toMatchObject({ durationSec: 185, timing: 'exact' });
	});

	it('returns null when no same-track candidate exists', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ result: { songs: [song(1, 'Other Song', 'Someone')] } })));
		await expect(fetchNeteaseLyricsForTrack(wanted)).resolves.toBeNull();
	});

	it('returns null when the lyric has fewer than two real lines', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(json({ result: { songs: [song(2, 'Ditto', 'NewJeans', 185572)] } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: '[00:00.100]Ditto - NewJeans' } }))
		);
		await expect(fetchNeteaseLyricsForTrack(wanted)).resolves.toBeNull();
	});

	it('tries the next same-track candidate when the first has only unsynced lyrics', async () => {
		const unsynced = '作词 : 无\nYou and me\n내 맘이 보이지\n한참을 쳐다봐';
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(json({ result: { songs: [song(1, 'Ditto', 'NewJeans', 185572), song(2, 'Ditto', 'NewJeans', 184900)] } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: unsynced } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: LRC } }))
		);
		const result = await fetchNeteaseLyricsForTrack(wanted);
		expect(result).toMatchObject({ matchKind: 'netease', trackName: 'Ditto' });
		expect(result!.syncedLyrics).toContain('[00:04.073]');
		expect(vi.mocked(fetch).mock.calls[2]![0]).toContain('id=2');
	});
});

describe('fetchNeteaseLyrics', () => {
	it('returns the first search result with synced lyrics', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(json({ result: { songs: [song(2, 'Ditto', 'NewJeans', 185572)] } }))
				.mockResolvedValueOnce(json({ lrc: { lyric: LRC } }))
		);
		const result = await fetchNeteaseLyrics('NewJeans Ditto');
		expect(result).toMatchObject({ matchKind: 'netease', trackName: 'Ditto' });
	});
});
