import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// AES-256-GCM at-rest encryption: base64url(iv):base64url(authTag):base64url(ciphertext).
export type SecretBoxKey = Buffer;

const IV_BYTES = 12;
const TAG_BYTES = 16;

export function deriveKeyFromSecret(secret: string | null | undefined): SecretBoxKey | null {
	const value = secret?.trim();
	if (!value) return null;
	return createHash('sha256').update(value).digest();
}

export function encryptSecret(plain: string, key: SecretBoxKey): string {
	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv('aes-256-gcm', key, iv);
	const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
	return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join(':');
}

function decryptRaw(iv: Buffer, authTag: Buffer, ciphertext: Buffer, keys: readonly (SecretBoxKey | null)[]): Buffer | null {
	if (iv.length !== IV_BYTES || authTag.length !== TAG_BYTES) return null;
	for (const key of keys) {
		if (!key) continue;
		try {
			const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
			decipher.setAuthTag(authTag);
			return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
		} catch {
			continue;
		}
	}
	return null;
}

export function decryptSecret(encrypted: string, keys: readonly (SecretBoxKey | null)[]): string | null {
	const parts = encrypted.split(':');
	if (parts.length !== 3) return null;
	const [ivPart, tagPart, dataPart] = parts as [string, string, string];
	const plain = decryptRaw(Buffer.from(ivPart, 'base64url'), Buffer.from(tagPart, 'base64url'), Buffer.from(dataPart, 'base64url'), keys);
	return plain ? plain.toString('utf8') : null;
}

export function decryptsWith(encrypted: string, key: SecretBoxKey | null): boolean {
	return decryptSecret(encrypted, [key]) !== null;
}

const BYTES_MAGIC = Buffer.from('SBX1', 'ascii');

/** Binary form of the same AES-256-GCM box: MAGIC | iv | authTag | ciphertext. */
export function encryptBytes(plain: Uint8Array, key: SecretBoxKey): Buffer {
	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv('aes-256-gcm', key, iv);
	const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
	return Buffer.concat([BYTES_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
}

export function isEncryptedBytes(data: Uint8Array): boolean {
	return data.length >= BYTES_MAGIC.length + IV_BYTES + TAG_BYTES && Buffer.from(data.subarray(0, BYTES_MAGIC.length)).equals(BYTES_MAGIC);
}

export function decryptBytes(data: Uint8Array, keys: readonly (SecretBoxKey | null)[]): Buffer | null {
	if (!isEncryptedBytes(data)) return null;
	const buf = Buffer.from(data);
	const ivStart = BYTES_MAGIC.length;
	const iv = buf.subarray(ivStart, ivStart + IV_BYTES);
	const authTag = buf.subarray(ivStart + IV_BYTES, ivStart + IV_BYTES + TAG_BYTES);
	const ciphertext = buf.subarray(ivStart + IV_BYTES + TAG_BYTES);
	return decryptRaw(iv, authTag, ciphertext, keys);
}
