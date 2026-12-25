import { describe, expect, it } from 'vitest';
import { extractPlayableQuery } from './playRequest.ts';

describe('extractPlayableQuery', () => {
	it('본문에 링크가 있으면 다른 글보다 링크를 먼저 뽑고 끝 구두점을 떼요', () => {
		expect(
			extractPlayableQuery({
				content: '이 노래 들어봐 https://youtu.be/dQw4w9WgXcQ!',
				embeds: []
			})
		).toBe('https://youtu.be/dQw4w9WgXcQ');
	});

	it('본문에 링크가 없으면 임베드 URL을 써요', () => {
		expect(
			extractPlayableQuery({
				content: '',
				embeds: [{ url: 'https://open.spotify.com/track/abc' } as never]
			})
		).toBe('https://open.spotify.com/track/abc');
	});

	it('링크가 없으면 멘션과 커스텀 이모지를 뺀 본문 텍스트를 곡 제목으로 써요', () => {
		expect(
			extractPlayableQuery({
				content: '<@12345> <:note:999> 요루시카 봄도둑',
				embeds: []
			})
		).toBe('요루시카 봄도둑');
	});

	it('비어 있거나 멘션만 있으면 null이에요', () => {
		expect(extractPlayableQuery({ content: '   ', embeds: [] })).toBeNull();
		expect(extractPlayableQuery({ content: '<@12345> <#99999>', embeds: [] })).toBeNull();
	});
});
