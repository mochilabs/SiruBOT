import { describe, expect, it } from 'vitest';
import { sniffImageMime } from './imageMime.ts';

describe('sniffImageMime', () => {
	it('PNG 시그니처(8바이트)를 정확히 판별해요', () => {
		expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))).toBe('image/png');
		expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00, 0x00]))).toBeNull();
		expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a]))).toBeNull();
	});

	it('JPEG 시그니처를 판별해요', () => {
		expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
		expect(sniffImageMime(new Uint8Array([0xff, 0xd8]))).toBeNull();
	});

	it('GIF87a와 GIF89a 시그니처를 판별해요', () => {
		expect(sniffImageMime(new TextEncoder().encode('GIF87a\x01\x00'))).toBe('image/gif');
		expect(sniffImageMime(new TextEncoder().encode('GIF89a\x01\x00'))).toBe('image/gif');
		expect(sniffImageMime(new TextEncoder().encode('GIF88a'))).toBeNull();
		expect(sniffImageMime(new TextEncoder().encode('GIF8'))).toBeNull();
	});

	it('WebP 시그니처(RIFF....WEBP)를 판별해요', () => {
		expect(sniffImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]))).toBe('image/webp');
		expect(sniffImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45]))).toBeNull();
		expect(sniffImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42]))).toBeNull();
	});

	it('빈 버퍼나 HTML/SVG 등은 null을 반환해요', () => {
		expect(sniffImageMime(new Uint8Array(0))).toBeNull();
		expect(sniffImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
	});
});
