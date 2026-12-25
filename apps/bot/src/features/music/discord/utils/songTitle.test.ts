import { describe, expect, it } from 'vitest';
import { songTitle } from './songTitle.ts';

const youtube = (title: string, author = '채널') => songTitle({ title, author, sourceName: 'youtube' });

describe('songTitle', () => {
	it.each([
		['ずっと真夜中でいいのに。『ミラーチューン』MV (ZUTOMAYO - MIRROR TUNE)', 'ミラーチューン'],
		['YOASOBI「アイドル」Official Music Video', 'アイドル'],
		['[MV] 아이유 - 밤편지', '밤편지'],
		['[한로로] 입춘 (Official Audio)', '입춘'],
		['米津玄師　－　Lemon　(Official Video)', 'Lemon'],
		["Queen - Don't Stop Me Now (Official Video)", "Don't Stop Me Now"],
		["aespa 에스파 'Supernova' MV", 'Supernova'],
		['[MV] TAK - ‘미완성인 안녕을’ feat. 미키마리아', '미완성인 안녕을'],
		['Artist - Track Name - Official MV', 'Track Name'],
		['【Official Music Video】みむかｩわナイストライ / Mimukauwa Nice Try', 'みむかｩわナイストライ / Mimukauwa Nice Try']
	])('%s', (title, expected) => {
		expect(youtube(title)).toBe(expected);
	});

	it('괄호 안의 따옴표나 -는 제목의 경계로 보지 않아요', () => {
		expect(youtube('계속 한밤중이면 좋을 텐데 – 밀러 튠 Music Video (ZUTOMAYO - MIRROR TUNE)')).toBe('밀러 튠');
		expect(youtube('LiSA - 紅蓮華 (アニメ「鬼滅の刃」OP)')).toBe('紅蓮華 (アニメ「鬼滅の刃」OP)');
		expect(youtube('Nanatsukaze - Connect the World [Flipbook music video]')).toBe('Connect the World [Flipbook music video]');
	});

	it('곡명 뒤에 나오는 작품 이름을 곡명으로 고르지 않아요', () => {
		expect(youtube('YOASOBI - 祝福 『機動戦士ガンダム 水星の魔女』OP')).toBe('祝福 『機動戦士ガンダム 水星の魔女』OP');
	});

	it('버전 정보는 남겨요', () => {
		expect(youtube("Hebi - '하강기류' Demo (UmYull Ver.)")).toBe('하강기류 (UmYull Ver.)');
		expect(youtube('Artist - Song (Live) (Official Video)')).toBe('Song (Live)');
	});

	it('뒤쪽이 채널 이름이면 앞쪽을 곡명으로 봐요', () => {
		expect(youtube('봄날 - BTS', 'BTS')).toBe('봄날');
		expect(youtube('ずっと真夜中でいいのに。 - 秒針を噛む / THE FIRST TAKE', 'THE FIRST TAKE')).toBe('秒針を噛む / THE FIRST TAKE');
	});

	it('나눌 수 없거나 곡명이 없으면 원래 제목을 그대로 둬요', () => {
		for (const title of ['Paper Lanterns', 'Official Music Video', '★★★ --- !!!', '']) expect(youtube(title)).toBe(title);
	});

	it('유튜브가 아니거나 Topic 채널이면 이미 곡명이라 건드리지 않아요', () => {
		const title = 'Song - Remastered 2011';
		expect(songTitle({ title, author: 'Artist', sourceName: 'spotify' })).toBe(title);
		expect(songTitle({ title, author: 'Artist' })).toBe(title);
		expect(youtube(title, 'Artist - Topic')).toBe(title);
	});
});
