import { describe, expect, it, vi } from 'vitest';
import { createApple, parseApple } from './apple.ts';
import { createGenie, parseGenie } from './genie.ts';
import { parseMelon } from './melon.ts';

const melonRow = (cls: string, rank: number, title: string, artists: string[]) => {
	const links = artists.map((name) => `<a href="/artist">${name}</a>`).join(', ');
	return `<tr class="${cls}" data-song-no="1"><td><span class="rank ">${rank}</span><span class="none">위</span></td>
		<td><img src="https://cdnimg.melon.co.kr/${rank}.jpg" alt=""/></td>
		<td><div class="ellipsis rank01"><span><a href="#" title="${title} 재생">${title}</a></span></div><br>
		<div class="ellipsis rank02">${links}<span class="checkEllipsis" style="display:none">${links}</span></div></td></tr>`;
};

const genieRow = (rank: number, title: string, artist: string) => `<tr class="list" songid="1">
	<td class="number">${rank}
		<span class="rank"><span class="rank-none"><span class="hide">유지</span></span></span></td>
	<td><img src="//image.genie.co.kr/${rank}.JPG" alt=""/></td>
	<td class="info"><a href="#" class="title ellipsis" title="재생">
			${title}</a> <a href="#" class="artist ellipsis">${artist}</a><a class="albumtitle">앨범</a></td></tr>`;

describe('멜론 차트', () => {
	it('순위, 제목, 가수를 읽고 숨겨진 가수 이름은 겹쳐 읽지 않아요', () => {
		const html = `<table>${melonRow('lst50', 1, 'Rock &amp; Roll', ['가수A', '가수B'])}${melonRow('lst100', 51, '둘째', ['가수C'])}</table>`;
		expect(parseMelon(html)).toEqual([
			{ rank: 1, title: 'Rock & Roll', artist: '가수A, 가수B', artworkUrl: 'https://cdnimg.melon.co.kr/1.jpg' },
			{ rank: 51, title: '둘째', artist: '가수C', artworkUrl: 'https://cdnimg.melon.co.kr/51.jpg' }
		]);
	});
});

describe('지니 차트', () => {
	it('순위 변동 글자와 19금 표시를 빼고 읽어요', () => {
		const html = `<table>${genieRow(3, '<span class="icon icon-19">19금</span> 제목', '가수')}</table>`;
		expect(parseGenie(html)).toEqual([{ rank: 3, title: '제목', artist: '가수', artworkUrl: 'https://image.genie.co.kr/3.JPG' }]);
	});

	it('두 쪽을 차례로 읽어 합쳐요', async () => {
		const fetchHtml = vi.fn(async (url: string) => `<table>${url.endsWith('pg=1') ? genieRow(1, '가', 'A') : genieRow(51, '나', 'B')}</table>`);
		await expect(createGenie(0).fetch(fetchHtml)).resolves.toMatchObject([{ rank: 1 }, { rank: 51 }]);
	});
});

describe('Apple Music 차트', () => {
	it('차트 이름에 적힌 나라의 피드를 읽어요', async () => {
		const fetchText = vi.fn(async () => '{"feed":{"results":[]}}');
		await createApple('apple-jp').fetch(fetchText);
		expect(fetchText).toHaveBeenCalledWith(expect.stringContaining('/v2/jp/'));
	});

	it('적힌 순서를 순위로 읽어요', () => {
		const json = JSON.stringify({
			feed: {
				results: [
					{ name: '첫 곡', artistName: '가수A', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' },
					{ name: '둘째 곡', artistName: '가수B & 가수C' }
				]
			}
		});
		expect(parseApple(json)).toEqual([
			{ rank: 1, title: '첫 곡', artist: '가수A', artworkUrl: 'https://is1-ssl.mzstatic.com/a/200x200bb.jpg' },
			{ rank: 2, title: '둘째 곡', artist: '가수B & 가수C' }
		]);
	});

	it('모양이 다른 응답은 실패로 봐요', () => {
		expect(() => parseApple('{"feed":{}}')).toThrow();
	});
});
