import { describe, expect, it } from 'vitest';
import { redactTtsStreamUrls } from './ttsStreamUrl.ts';

describe('redactTtsStreamUrls', () => {
	it('redacts the token and keeps the rest', () => {
		expect(redactTtsStreamUrls('load failed http://router:8000/tts/stream/0123456789abcdef0123456789abcdef: 404')).toBe(
			'load failed http://router:8000/tts/stream/[redacted]: 404'
		);
	});

	it('is case-insensitive and handles multiple urls', () => {
		const out = redactTtsStreamUrls('a /tts/stream/ABCDEF0123456789ABCDEF0123456789 b /tts/stream/0123456789abcdef');
		expect(out).toBe('a /tts/stream/[redacted] b /tts/stream/[redacted]');
	});

	it('leaves short tokens, other paths and plain text untouched', () => {
		for (const text of ['/tts/stream/abc123', 'https://youtu.be/dQw4w9WgXcQ', 'plain error', '']) {
			expect(redactTtsStreamUrls(text)).toBe(text);
		}
	});
});
