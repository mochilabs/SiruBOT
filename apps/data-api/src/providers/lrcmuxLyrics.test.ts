import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLrcmuxLyricsForTrack } from './lrcmuxLyrics.ts';

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), { status });
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchLrcmuxLyricsForTrack', () => {
	const wanted = { rawTitle: 'Ditto', track: 'Ditto', artist: 'NewJeans', durationMs: 186_000 };

	it('returns synced LRC with word data dropped', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				json({
					track: { title: 'Ditto', artist: 'NewJeans', duration: 186 },
					lines: [
						{ text: 'Woo woo', start: 2155, end: 6022, words: [{ text: 'Woo', start: 2155 }] },
						{ text: 'Stay in the middle', start: 6022, end: 9500 }
					]
				})
			)
		);
		const result = await fetchLrcmuxLyricsForTrack(wanted);
		expect(result).toMatchObject({ matchKind: 'lrcmux', trackName: 'Ditto', artistName: 'NewJeans' });
		expect(result!.syncedLyrics).toBe('[00:02.16]Woo woo\n[00:06.02]Stay in the middle');
		expect(result!.plainLyrics).toBe('Woo woo\nStay in the middle');
		expect(result!.hasWordSync).toBe(false);
	});

	it('rejects a title mismatch', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				json({
					track: { title: 'Other', artist: 'NewJeans' },
					lines: [
						{ text: 'a', start: 1000 },
						{ text: 'b', start: 2000 }
					]
				})
			)
		);
		await expect(fetchLrcmuxLyricsForTrack(wanted)).resolves.toBeNull();
	});

	it('rejects an artist mismatch', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				json({
					track: { title: 'Ditto', artist: 'Someone Else' },
					lines: [
						{ text: 'a', start: 1000 },
						{ text: 'b', start: 2000 }
					]
				})
			)
		);
		await expect(fetchLrcmuxLyricsForTrack(wanted)).resolves.toBeNull();
	});

	it('strips leading credit and cover-banner lines', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				json({
					track: { title: 'Blueming', artist: 'IU', duration: 217 },
					lines: [
						{ text: '「本歌曲翻唱由Vemus未音提供 一键翻唱如此简单！」', start: 0, end: 9300 },
						{ text: '뭐해라는 두 글자에', start: 9300, end: 11840 },
						{ text: '네가 보고 싶어', start: 11840, end: 15000 }
					]
				})
			)
		);
		const result = await fetchLrcmuxLyricsForTrack({ rawTitle: 'Blueming', track: 'Blueming', artist: 'IU', durationMs: 217_000 });
		expect(result!.syncedLyrics).not.toContain('翻唱');
		expect(result!.syncedLyrics).toContain('뭐해라는 두 글자에');
	});

	it('returns null when there are fewer than two timed lines', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(json({ track: { title: 'Ditto', artist: 'NewJeans' }, lines: [{ text: 'only one', start: 1000 }] }))
		);
		await expect(fetchLrcmuxLyricsForTrack(wanted)).resolves.toBeNull();
	});

	it('길이를 모르면 싱크는 버리고 글만 써요', async () => {
		const lines = [
			{ text: 'a', start: 1000 },
			{ text: 'b', start: 2000 }
		];
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ track: { title: 'Ditto', artist: 'NewJeans' }, lines })));
		await expect(fetchLrcmuxLyricsForTrack(wanted)).resolves.toMatchObject({ plainLyrics: 'a\nb', syncedLyrics: null, timing: 'unknown' });
	});
});
