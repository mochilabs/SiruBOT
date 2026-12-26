// Error codes shown to users so a screenshot alone finds the Sentry event. Browser-safe: no node imports.
import { KST_OFFSET_MS } from './kst.js';

/** Sentry tag that holds the code; search `error_code:<code>` in Sentry. */
export const ERROR_CODE_TAG = 'error_code';

// No 0/O, 1/I/L, so a code read off a screenshot is typed back without guessing.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 8;

export function createErrorCode(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
	return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

/** `YYYY-MM-DD HH:mm:ss KST`, the time to match against Sentry next to the code. */
export function formatErrorTime(at: Date): string {
	const shifted = new Date(at.getTime() + KST_OFFSET_MS);
	const p = (n: number) => String(n).padStart(2, '0');
	return `${shifted.getUTCFullYear()}-${p(shifted.getUTCMonth() + 1)}-${p(shifted.getUTCDate())} ${p(shifted.getUTCHours())}:${p(shifted.getUTCMinutes())}:${p(shifted.getUTCSeconds())} KST`;
}
