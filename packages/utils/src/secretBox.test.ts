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

	it('이전 버전이 만든 암호문을 그대로 읽어요', () => {
		expect(decryptSecret('Sqc4FKTCqlmaIRgX:YAj6RhZIiNxMAgsv9h20bg:F4cwjCw', [key])).toBe('hello');
		expect(decryptBytes(Buffer.from('U0JYMQOs0pxCnT3-rX3BOudLRTp8_YBajDeFMwU38Aqsg1wyKA', 'base64url'), [key])?.toString('utf8')).toBe('hello');
	});

	it('빈 값도 암호화한 뒤 그대로 복원해요', () => {
		expect(decryptSecret(encryptSecret('', key), [key])).toBe('');
		expect(decryptBytes(encryptBytes(new Uint8Array(0), key), [key])).toEqual(Buffer.alloc(0));
		expect(decryptSecret(encryptSecret('', key), [other])).toBeNull();
	});

	it('잘린 인증 태그, 길이가 다른 IV, 조각 수가 다른 값은 거절해요', () => {
		const [iv, tag, data] = encryptSecret('hello', key).split(':') as [string, string, string];
		const shortTag = Buffer.from(tag, 'base64url').subarray(0, 4).toString('base64url');
		const longIv = Buffer.concat([Buffer.from(iv, 'base64url'), Buffer.from([0])]).toString('base64url');
		expect(decryptSecret([iv, shortTag, data].join(':'), [key])).toBeNull();
		expect(decryptSecret([longIv, tag, data].join(':'), [key])).toBeNull();
		expect(decryptSecret([iv, tag, data, 'extra'].join(':'), [key])).toBeNull();
		expect(decryptSecret([iv, tag].join(':'), [key])).toBeNull();
	});

	it('키 없이 암호화하면 빈 값 대신 오류를 내요', () => {
		expect(() => encryptSecret('hello', null as never)).toThrow();
	});
});
