import { describe, expect, it } from 'vitest';
import { playlistCovers } from './playlistCover.js';

const url = (name: string) => `https://i.ytimg.com/vi/${name}/hqdefault.jpg`;

describe('playlistCovers', () => {
	it('겹치는 그림을 빼고 앞에서 네 장을 골라요', () => {
		expect(playlistCovers([url('a'), url('a'), null, url('b'), url('c'), url('d'), url('e')])).toEqual(['a', 'b', 'c', 'd'].map(url));
	});

	it('네 장이 안 되면 첫 장만, 쓸 그림이 없으면 아무것도 안 줘요', () => {
		expect(playlistCovers([url('a'), url('b'), url('c')])).toEqual([url('a')]);
		expect(playlistCovers([null, undefined, '', 'http://example.com/a.jpg'])).toEqual([]);
	});
});
