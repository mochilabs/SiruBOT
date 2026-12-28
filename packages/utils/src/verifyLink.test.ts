import { describe, expect, it } from 'vitest';
import { isVerifyPath, maskVerifyLinks } from './verifyLink.ts';

const TOKEN = 'aB3-_'.repeat(8) + 'xyz';

describe('maskVerifyLinks', () => {
	it.each([
		[`https://siru.example/verify/${TOKEN}`, 'https://siru.example/verify/[redacted]'],
		[`POST /api/verify/${TOKEN}?_rsc=1`, 'POST /api/verify/[redacted]?_rsc=1'],
		[`/login?next=%2Fverify%2F${TOKEN}`, '/login?next=%2Fverify%2F[redacted]'],
		[`/verify/${TOKEN} -> /verify/${TOKEN}`, '/verify/[redacted] -> /verify/[redacted]']
	])('%s', (text, masked) => expect(maskVerifyLinks(text)).toBe(masked));

	it.each(['/verify/[token]', '/verify/:token', '/api/verify/status', '/servers/123456789012345678/security'])('keeps %s', (text) =>
		expect(maskVerifyLinks(text)).toBe(text)
	);
});

it('knows the verification page by its path', () => {
	expect([`/verify/${TOKEN}`, '/', '/servers/1/verify'].map(isVerifyPath)).toEqual([true, false, false]);
});
