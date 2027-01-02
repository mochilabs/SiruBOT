import { describe, expect, it } from 'vitest';
import { isAllowedImageUrl } from './images.ts';

describe('isAllowedImageUrl (이미지 allowlist)', () => {
	it('Discord CDN과 유튜브, 스포티파이, 사운드클라우드 그림 호스트만 허용해요', () => {
		expect(isAllowedImageUrl('https://cdn.discordapp.com/avatars/1/a.png')).toBe(true);
		expect(isAllowedImageUrl('https://media.discordapp.net/attachments/1/2/x.png')).toBe(true);
		expect(isAllowedImageUrl('https://i.ytimg.com/vi/abc/hqdefault.jpg')).toBe(true);
		expect(isAllowedImageUrl('https://img.youtube.com/vi/abc/0.jpg')).toBe(true);
		expect(isAllowedImageUrl('https://yt3.ggpht.com/a/photo.jpg')).toBe(true);
		expect(isAllowedImageUrl('https://i.scdn.co/image/abc')).toBe(true);
		expect(isAllowedImageUrl('https://i1.sndcdn.com/artworks-abc-t500x500.jpg')).toBe(true);
	});

	it('허용 호스트가 아니면 거부해요', () => {
		expect(isAllowedImageUrl('https://example.com/a.png')).toBe(false);
		expect(isAllowedImageUrl('https://cdn.discordapp.com.evil.example/a.png')).toBe(false);
		expect(isAllowedImageUrl('https://evilcdn.discordapp.com/a.png')).toBe(false);
	});

	it('http/https가 아니면 거부해요', () => {
		expect(isAllowedImageUrl('ftp://cdn.discordapp.com/a.png')).toBe(false);
		expect(isAllowedImageUrl('file:///etc/passwd')).toBe(false);
		expect(isAllowedImageUrl('javascript:alert(1)')).toBe(false);
	});

	it('URL로 파싱할 수 없으면 거부해요', () => {
		expect(isAllowedImageUrl('not a url')).toBe(false);
		expect(isAllowedImageUrl('')).toBe(false);
	});

	it('호스트 대소문자·포트·경로는 판정에 영향 없어요', () => {
		expect(isAllowedImageUrl('https://CDN.DISCORDAPP.COM/a.png')).toBe(true);
		expect(isAllowedImageUrl('https://cdn.discordapp.com:443/a.png?v=1')).toBe(true);
	});
});
