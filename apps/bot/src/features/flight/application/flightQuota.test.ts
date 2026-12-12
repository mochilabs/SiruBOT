import { describe, expect, it } from 'vitest';
import { createFlightQuota } from './flightQuota.ts';

describe('flight quota', () => {
	it('limits per day and cools down per user', () => {
		let t = 0;
		const quota = createFlightQuota({ dailyLimit: 2, now: () => t });
		expect(quota.allow('g', 'a')).toBe('ok');
		expect(quota.allow('g', 'a')).toBe('cooldown');
		expect(quota.allow('g', 'b')).toBe('ok');
		expect(quota.allow('g', 'c')).toBe('daily_limit');
		t += 24 * 60 * 60 * 1000;
		expect(quota.allow('g', 'c')).toBe('ok');
	});
});
