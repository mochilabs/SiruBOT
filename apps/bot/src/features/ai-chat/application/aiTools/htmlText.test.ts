import { describe, expect, it } from 'vitest';
import { elements, stripTags } from './htmlText.ts';

describe('stripTags', () => {
	it.each([
		['<p>안녕</p><p>하세요</p>', '안녕하세요'],
		['앞<!-- <b>주석</b> -->뒤', '앞 뒤'],
		['앞<SCRIPT src="a">alert("<b>")</SCRIPT >뒤', '앞 뒤'],
		['3 < 5 그리고 a<b>굵게</b>', '3 < 5 그리고 a굵게'],
		['&amp;lt;b&gt; &quot;인용&quot;', '&lt;b> "인용"'],
		['본문<style>.a{}', '본문'],
		['본문<a href="', '본문']
	])('%s', (html, expected) => {
		expect(stripTags(html)).toBe(expected);
	});
});

describe('깨진 HTML 처리 시간', () => {
	it.each(['<', '<a', '<title', '<title>', '<!--', '<script', '<script>', '</script', '<a href="', '<!-- -->', '&amp;'])(
		'40만 자의 "%s" 반복도 1초 안에 끝나요',
		(unit) => {
			const html = unit.repeat(Math.ceil(400_000 / unit.length));
			const startedAt = performance.now();
			stripTags(html);
			for (const { body } of elements(html, 'title')) stripTags(body);
			for (const { body } of elements(html, 'a')) stripTags(body);
			expect(performance.now() - startedAt).toBeLessThan(1_000);
		}
	);
});
