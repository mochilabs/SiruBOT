import { describe, expect, it } from 'vitest';
import { renderCaptcha } from './captcha.tsx';

describe('renderCaptcha', () => {
	it('draws a PNG that is different every time, even for the same letters', async () => {
		const [first, second] = await Promise.all([renderCaptcha('K7MPX'), renderCaptcha('K7MPX')]);
		expect(first.subarray(1, 4).toString()).toBe('PNG');
		expect(first.equals(second)).toBe(false);
	});
});
