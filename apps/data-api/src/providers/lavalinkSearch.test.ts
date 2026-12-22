import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchLavalinkYoutube } from './lavalinkSearch.ts';

afterEach(() => vi.unstubAllGlobals());

function stubTracks(uris: (string | null)[]) {
	const data = uris.map((uri, index) => ({ info: { identifier: `id${index}`, title: 't', author: 'a', length: 1, uri } }));
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => Response.json({ loadType: 'search', data }))
	);
}

describe('searchLavalinkYoutube', () => {
	it('http(s)가 아닌 주소는 버리고 영상 ID로 주소를 만들어요', async () => {
		stubTracks(['https://youtu.be/ok', 'javascript:alert(1)', 'data:text/html,x', null]);
		const tracks = await searchLavalinkYoutube('http://lavalink:2333', 'pw', 'q');
		expect(tracks.map((track) => track.url)).toEqual([
			'https://youtu.be/ok',
			'https://www.youtube.com/watch?v=id1',
			'https://www.youtube.com/watch?v=id2',
			'https://www.youtube.com/watch?v=id3'
		]);
	});
});
