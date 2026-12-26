import { describe, expect, it } from 'vitest';

import { createErrorCode, formatErrorTime } from './errorCode.js';

describe('createErrorCode', () => {
	it('makes 8 characters without look-alike letters', () => {
		for (let i = 0; i < 200; i++) {
			expect(createErrorCode()).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
		}
	});

	it('does not repeat across calls', () => {
		const codes = new Set(Array.from({ length: 500 }, () => createErrorCode()));
		expect(codes.size).toBe(500);
	});
});

describe('formatErrorTime', () => {
	it('prints KST wall-clock time with seconds', () => {
		expect(formatErrorTime(new Date('2026-12-20T05:04:03Z'))).toBe('2026-12-20 14:04:03 KST');
	});

	it('rolls the date over at KST midnight', () => {
		expect(formatErrorTime(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01 00:00:00 KST');
	});
});
