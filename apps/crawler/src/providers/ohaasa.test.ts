import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchOhaasaRaw } from './ohaasa.ts';

const feed = (onair_date: string) => [
	{
		onair_date,
		detail: [
			{ ranking_no: '2', horoscope_st: '09', horoscope_text: '良い成果を残せるよ♪\tアクティブな行動が幸運のカギ\t\t\tかき揚げ丼' },
			{ ranking_no: '1', horoscope_st: '02', horoscope_text: '大きなチャンスをつかめる予感\t\t白色' }
		]
	}
];

const TV_HTML = `<ul class="rank-box"><li><a data-label="uo"></a></li></ul>
<div class="seiza-box" id="uo"><div class="read-area"><p class="read">良い日</p></div></div></div><!-- seiza-area -->`;

function stubUpstreams({ official, tv }: { official: () => Response; tv: () => Response }) {
	const fetchMock = vi.fn(async (url: string) => (url.includes('tv-asahi') ? tv() : official()));
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

const blocked = () => new Response(null, { status: 406 });

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('fetchOhaasaRaw', () => {
	it('uses the official feed on a broadcast day, sorted by rank', async () => {
		vi.setSystemTime(new Date('2026-12-29T09:00:00+09:00'));
		const fetchMock = stubUpstreams({ official: () => Response.json(feed('20261229')), tv: blocked });
		const daily = await fetchOhaasaRaw();
		expect(daily).toMatchObject({ date: '2026/12/29', source: 'ohaasa' });
		expect(daily.horoscopes.map((h) => [h.rank, h.zodiacCode, h.lucky])).toEqual([
			[1, '02', '白色'],
			[2, '09', 'かき揚げ丼']
		]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("takes today's feed before the 07:00 day change", async () => {
		vi.setSystemTime(new Date('2026-12-29T06:50:00+09:00'));
		const fetchMock = stubUpstreams({ official: () => Response.json(feed('20261229')), tv: blocked });
		expect((await fetchOhaasaRaw()).date).toBe('2026/12/29');
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('uses TV Asahi on a day off when it is reachable', async () => {
		vi.setSystemTime(new Date('2026-12-26T09:00:00+09:00'));
		stubUpstreams({ official: () => Response.json(feed('20261225')), tv: () => new Response(TV_HTML) });
		expect(await fetchOhaasaRaw()).toMatchObject({ date: '2026/12/26', source: 'tv-asahi' });
	});

	it('serves the last broadcast with its own date when TV Asahi refuses', async () => {
		vi.setSystemTime(new Date('2026-12-26T09:00:00+09:00'));
		stubUpstreams({ official: () => Response.json(feed('20261225')), tv: blocked });
		expect(await fetchOhaasaRaw()).toMatchObject({ date: '2026/12/25', source: 'ohaasa' });
	});

	it('fails when neither source answers', async () => {
		vi.setSystemTime(new Date('2026-12-29T09:00:00+09:00'));
		stubUpstreams({ official: () => new Response(null, { status: 500 }), tv: blocked });
		await expect(fetchOhaasaRaw()).rejects.toThrow('406');
	});
});
