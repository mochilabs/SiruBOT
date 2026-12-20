import { beforeEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => {
	const scope = { setTag: vi.fn() };
	return {
		scope,
		captureException: vi.fn(),
		withScope: vi.fn((callback: (s: typeof scope) => void) => callback(scope))
	};
});

vi.mock('@sentry/node', () => ({ withScope: sentry.withScope, captureException: sentry.captureException }));

import { errorStampLine, reportError } from './errorReport.ts';

describe('reportError', () => {
	beforeEach(() => vi.clearAllMocks());

	it('tags the Sentry event with the same code it returns', () => {
		const error = new Error('boom');
		const stamp = reportError(error);

		expect(sentry.scope.setTag).toHaveBeenCalledWith('error_code', stamp.code);
		expect(sentry.captureException).toHaveBeenCalledWith(error);
		expect(stamp.time).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} KST$/);
	});

	it('lets the caller add its own tags before capture', () => {
		reportError(new Error('boom'), (scope) => scope.setTag('command', 'play'));

		expect(sentry.scope.setTag).toHaveBeenCalledWith('command', 'play');
	});
});

describe('errorStampLine', () => {
	it('prints the code and time as a small Discord line', () => {
		expect(errorStampLine({ code: 'K7M2QX9A', time: '2026-12-20 14:04:03 KST' })).toBe('-# 오류 코드 `K7M2QX9A` · 2026-12-20 14:04:03 KST');
	});
});
