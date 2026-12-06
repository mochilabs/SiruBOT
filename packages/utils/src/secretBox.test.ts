import { describe, expect, it } from 'vitest';
import { decryptBytes, decryptSecret, deriveKeyFromSecret, encryptBytes, encryptSecret, isEncryptedBytes } from './secretBox.ts';

const key = deriveKeyFromSecret('primary-key')!;
const other = deriveKeyFromSecret('other-key')!;

describe('secretBox', () => {
	it('문자열을 암호화하고 같은 키로 복원해요', () => {
		const sealed = encryptSecret('hello', key);
		expect(sealed).not.toContain('hello');
		expect(decryptSecret(sealed, [other, key])).toBe('hello');
		expect(decryptSecret(sealed, [other])).toBeNull();
	});

	it('바이트를 암호화하고 여러 후보 키 중 맞는 키로 복원해요', () => {
		const plain = Buffer.from([0x1f, 0x8b, 1, 2, 3]);
		const sealed = encryptBytes(plain, key);
		expect(isEncryptedBytes(sealed)).toBe(true);
		expect(decryptBytes(sealed, [other, key])).toEqual(plain);
		expect(decryptBytes(sealed, [other])).toBeNull();
	});

	it('암호화되지 않은 바이트는 암호문으로 보지 않아요', () => {
		const gzip = Buffer.from([
			0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24
		]);
		expect(isEncryptedBytes(gzip)).toBe(false);
		expect(decryptBytes(gzip, [key])).toBeNull();
	});
});
