import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLrcmuxLyricsForTrack } from './lrcmuxLyrics.ts';
import { configureLyricsProviders, fetchLyricsForTrack, lyricsBreaker } from './lyricsSearch.ts';
import { LyricsHttpError } from './lyricsShared.ts';
import { fetchNeteaseLyricsForTrack } from './neteaseLyrics.ts';
import type { CrawlerLyrics, LyricsProvider } from '@sirubot/utils/crawlerContract';
import { fetchCaptionLyrics } from './youtubeCaptions.ts';

vi.mock('./youtubeCaptions.ts', () => ({ fetchCaptionLyrics: vi.fn() }));
vi.mock('./neteaseLyrics.ts', () => ({ fetchNeteaseLyricsForTrack: vi.fn(), fetchNeteaseLyrics: vi.fn() }));
vi.mock('./lrcmuxLyrics.ts', () => ({ fetchLrcmuxLyricsForTrack: vi.fn() }));

const netease = vi.mocked(fetchNeteaseLyricsForTrack);
const lrcmux = vi.mocked(fetchLrcmuxLyricsForTrack);
const captions = vi.mocked(fetchCaptionLyrics);

const query = { title: 'Ditto', artist: 'NewJeans', durationMs: 186_000, sourceName: 'spotify' };
const withVideo = { ...query, videoId: 'dQw4w9WgXcQ' };
const synced = { trackName: 'Ditto', artistName: 'NewJeans', duration: 186, plainLyrics: 'p', syncedLyrics: '[00:01.00] a' };
const plain = { ...synced, syncedLyrics: null };

function result(provider: LyricsProvider, over: Partial<CrawlerLyrics> = {}): CrawlerLyrics {
	return { trackName: 'Ditto', artistName: 'NewJeans', plainLyrics: 'a', syncedLyrics: '[00:01.00]a', timing: 'exact', provider, ...over };
}

/** LRCLIB의 두 주소만 흉내 내요. 나머지 제공처는 위에서 mock해요. */
function stubLrclib(routes: { get?: unknown; search?: unknown; delayMs?: number; status?: number }) {
	const mock = vi.fn(async (input: string, _init?: RequestInit) => {
		if (routes.delayMs) await new Promise((resolve) => setTimeout(resolve, routes.delayMs));
		if (routes.status) return new Response('', { status: routes.status });
		const body = new URL(input).pathname.endsWith('/get') ? routes.get : (routes.search ?? []);
		return body === undefined ? new Response('{}', { status: 404 }) : new Response(JSON.stringify(body));
	});
	vi.stubGlobal('fetch', mock);
	return mock;
}

const later = <T>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

describe('fetchLyricsForTrack', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		netease.mockReset().mockResolvedValue(null);
		lrcmux.mockReset().mockResolvedValue(null);
		captions.mockReset().mockResolvedValue({ status: 'none' });
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		configureLyricsProviders({ lrclib: true, captions: true, netease: true, lrcmux: true });
		for (const name of ['lrclib', 'captions', 'netease', 'lrcmux']) lyricsBreaker.recordSuccess(name);
	});

	async function settle<T>(promise: Promise<T>, ms: number): Promise<T> {
		promise.catch(() => undefined);
		await vi.advanceTimersByTimeAsync(ms);
		return promise;
	}

	it('LRCLIB에 길이가 맞는 싱크 가사가 있으면 다른 곳에 묻지 않아요', async () => {
		stubLrclib({ get: synced });
		await expect(settle(fetchLyricsForTrack(withVideo), 0)).resolves.toMatchObject({ provider: 'lrclib', timing: 'exact' });
		expect(netease).not.toHaveBeenCalled();
		expect(captions).not.toHaveBeenCalled();
	});

	it('LRCLIB가 못 찾으면 기다리지 않고 나머지에 동시에 물어요', async () => {
		stubLrclib({});
		netease.mockResolvedValue(result('netease'));
		await expect(settle(fetchLyricsForTrack(withVideo), 0)).resolves.toMatchObject({ provider: 'netease', complete: true });
		expect(lrcmux).toHaveBeenCalledTimes(1);
		expect(captions).toHaveBeenCalledTimes(1);
	});

	it('LRCLIB가 잠깐 기다리라고 하면 한 번 더 물어요', async () => {
		vi.useRealTimers();
		const lrclib = vi
			.fn()
			.mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '0.05' } }))
			.mockImplementation(async () => new Response(JSON.stringify(synced)));
		vi.stubGlobal('fetch', lrclib);
		await expect(fetchLyricsForTrack(query)).resolves.toMatchObject({ provider: 'lrclib' });
		expect(netease).not.toHaveBeenCalled();
	});

	it('LRCLIB가 느리면 0.8초 뒤에 나머지를 부르고, 요청을 끊어요', async () => {
		const lrclib = stubLrclib({ get: synced, delayMs: 3_000 });
		netease.mockResolvedValue(result('netease'));
		const found = fetchLyricsForTrack(query);
		await vi.advanceTimersByTimeAsync(700);
		expect(netease).not.toHaveBeenCalled();
		await expect(settle(found, 700)).resolves.toMatchObject({ provider: 'netease' });
		expect(lrclib.mock.calls[0]![1]!.signal!.aborted).toBe(true);
	});

	it('LRCLIB가 고장 나도 다른 곳의 가사를 써요', async () => {
		stubLrclib({ status: 500 });
		lrcmux.mockResolvedValue(result('lrcmux'));
		await expect(settle(fetchLyricsForTrack(query), 0)).resolves.toMatchObject({ provider: 'lrcmux' });
	});

	it('첫 싱크 가사가 나온 뒤 0.5초 안에 온 앞 순서의 결과를 골라요', async () => {
		stubLrclib({});
		lrcmux.mockResolvedValue(result('lrcmux'));
		netease.mockImplementation(() => later(result('netease'), 300));
		await expect(settle(fetchLyricsForTrack(query), 300)).resolves.toMatchObject({ provider: 'netease' });
	});

	it('싱크가 있고 길이가 맞는 결과를 먼저 골라요', async () => {
		stubLrclib({ get: plain });
		netease.mockResolvedValue(result('netease', { timing: 'near' }));
		lrcmux.mockResolvedValue(result('lrcmux'));
		await expect(settle(fetchLyricsForTrack(query), 0)).resolves.toMatchObject({ provider: 'lrcmux' });
	});

	it('영상 자막은 번역까지 함께 돌려줘요', async () => {
		stubLrclib({ get: plain });
		captions.mockResolvedValue({
			status: 'ok',
			captions: { lines: [{ startMs: 1000, text: 'line', endMs: null }], koreanByLine: { line: '줄' } }
		});
		await expect(settle(fetchLyricsForTrack(withVideo), 0)).resolves.toMatchObject({
			provider: 'captions',
			syncedLyrics: '[00:01.00]line',
			captionTranslation: { line: '줄' }
		});
	});

	it('글만 찾았는데 답하지 못한 곳이 있으면 complete가 false예요', async () => {
		stubLrclib({ get: plain });
		captions.mockResolvedValue({ status: 'error' });
		await expect(settle(fetchLyricsForTrack(withVideo), 0)).resolves.toMatchObject({ provider: 'lrclib', complete: false });
	});

	it('아무도 답하지 않아도 7초 안에 끝나요', async () => {
		stubLrclib({ get: plain });
		netease.mockImplementation(() => new Promise(() => undefined));
		lrcmux.mockImplementation(() => new Promise(() => undefined));
		await expect(settle(fetchLyricsForTrack(query), 7_000)).resolves.toMatchObject({ provider: 'lrclib', complete: false });
	});

	it('모두 못 찾으면 없음, 모두 고장이면 오류예요', async () => {
		stubLrclib({});
		await expect(settle(fetchLyricsForTrack(query), 0)).rejects.toMatchObject({ name: 'LyricsNotFoundError', complete: true });
		stubLrclib({ status: 500 });
		netease.mockRejectedValue(new Error('down'));
		lrcmux.mockRejectedValue(new Error('down'));
		await expect(settle(fetchLyricsForTrack(query), 0)).rejects.toThrow('every lyrics provider failed');
	});

	it('429를 준 곳은 알려 준 시간만큼 바로 쉬어요', async () => {
		stubLrclib({});
		netease.mockRejectedValue(new LyricsHttpError('music.163.com', 429, 60_000));
		await settle(fetchLyricsForTrack(query), 0).catch(() => undefined);
		await settle(fetchLyricsForTrack(query), 0).catch(() => undefined);
		expect(netease).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(60_000);
		await settle(fetchLyricsForTrack(query), 0).catch(() => undefined);
		expect(netease).toHaveBeenCalledTimes(2);
	});

	it('꺼 둔 제공처에는 묻지 않아요', async () => {
		configureLyricsProviders({ lrclib: false, captions: true, netease: false, lrcmux: true });
		const lrclib = stubLrclib({ get: synced });
		lrcmux.mockResolvedValue(result('lrcmux'));
		await expect(settle(fetchLyricsForTrack(query), 0)).resolves.toMatchObject({ provider: 'lrcmux', complete: true });
		expect(lrclib).not.toHaveBeenCalled();
		expect(netease).not.toHaveBeenCalled();
	});

	it('LRCLIB 검색 결과에서 같은 곡의 단어 싱크를 골라요', async () => {
		stubLrclib({
			search: [
				{ ...synced, instrumental: true },
				{ ...synced, artistName: 'Cover Band' },
				{ ...synced, duration: 200 },
				plain,
				{ ...synced, duration: 187, syncedLyrics: '[00:01.00] mine' }
			]
		});
		await expect(settle(fetchLyricsForTrack(query), 0)).resolves.toMatchObject({ syncedLyrics: '[00:01.00] mine' });
	});

	it('곡이 끝난 뒤까지 이어지는 가사 대신 같은 곡의 다른 가사를 골라요', async () => {
		const longer = { ...synced, syncedLyrics: '[00:01.00] a\n[05:29.11] other version' };
		stubLrclib({ get: longer, search: [longer, { ...synced, syncedLyrics: '[00:01.00] mine' }] });
		await expect(settle(fetchLyricsForTrack(query), 0)).resolves.toMatchObject({ syncedLyrics: '[00:01.00] mine', timing: 'exact' });
	});

	it('곡이 끝난 뒤까지 이어지는 가사밖에 없으면 따라가지 않게 near로 알려요', async () => {
		stubLrclib({ get: { ...synced, syncedLyrics: '[00:01.00] a\n[05:29.11] other version' } });
		await expect(settle(fetchLyricsForTrack(query), 0)).resolves.toMatchObject({ provider: 'lrclib', timing: 'near' });
		expect(netease).toHaveBeenCalled();
	});

	describe('유튜브 제목에서 나눈 이름과 다듬은 이름', () => {
		const video = { title: "NewJeans 'Ditto' Official MV", artist: 'HYBE LABELS', durationMs: 186_000, sourceName: 'youtube' };
		const askedTitles = () => netease.mock.calls.map(([wanted]) => `${wanted.artist} - ${wanted.track}`);

		it('한쪽에서 확실한 가사를 찾으면 다른 이름으로는 묻지 않아요', async () => {
			stubLrclib({});
			netease.mockResolvedValue(result('netease'));
			await settle(fetchLyricsForTrack(video), 0);
			expect(askedTitles()).toEqual(['NewJeans - Ditto']);
		});

		it('첫 이름으로 없으면 다른 이름으로도 찾아요', async () => {
			stubLrclib({});
			netease.mockResolvedValueOnce(null).mockResolvedValueOnce(result('netease'));
			await expect(settle(fetchLyricsForTrack(video), 0)).resolves.toMatchObject({ provider: 'netease' });
			expect(askedTitles()).toEqual(['NewJeans - Ditto', "HYBE LABELS - NewJeans 'Ditto'"]);
		});

		it('둘 다 찾으면 길이와 가수가 더 맞는 쪽을 골라요', async () => {
			stubLrclib({});
			netease
				.mockResolvedValueOnce(result('netease', { artistName: '다른 가수', syncedLyrics: '[00:01.00]other' }))
				.mockResolvedValueOnce(result('netease', { syncedLyrics: '[00:01.00]mine' }));
			await expect(settle(fetchLyricsForTrack(video), 0)).resolves.toMatchObject({
				syncedLyrics: '[00:01.00]mine'
			});
		});

		it('두 번째 이름을 찾다가 실패해도 첫 이름으로 찾은 가사를 써요', async () => {
			stubLrclib({});
			netease.mockResolvedValueOnce(result('netease', { timing: 'near' })).mockRejectedValueOnce(new Error('down'));
			await expect(settle(fetchLyricsForTrack(video), 0)).resolves.toMatchObject({ timing: 'near' });
		});
	});
});
