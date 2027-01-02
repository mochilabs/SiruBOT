import { describe, expect, it } from 'vitest';
import {
	BUILTIN_EQ_PRESETS,
	EQ_BAND_COUNT,
	clampEqDb,
	dbToLavalinkGain,
	eqToLavalinkBands,
	lavalinkBandsToEq,
	lavalinkGainToDb,
	normalizeToggles
} from './audioFilters.ts';

describe('normalizeToggles', () => {
	it('keeps only the later of nightcore and vaporwave', () => {
		expect(normalizeToggles(['nightcore', 'karaoke', '8d', 'vaporwave'])).toEqual(['karaoke', 'vaporwave']);
		expect(normalizeToggles(['vaporwave', 'nightcore'])).toEqual(['nightcore']);
	});

	it('drops unknown names and duplicates', () => {
		expect(normalizeToggles(['karaoke', 'bassboost', 'karaoke'])).toEqual(['karaoke']);
	});
});

describe('clampEqDb', () => {
	it('snaps to 0.5 dB steps inside the range', () => {
		expect(clampEqDb(2.26)).toBe(2.5);
		expect(clampEqDb(-30)).toBe(-12);
		expect(clampEqDb(9)).toBe(9);
		expect(clampEqDb(20)).toBe(12);
		expect(clampEqDb(Number.NaN)).toBe(0);
	});
});

describe('dB and Lavalink gain', () => {
	it('maps +6 dB to a doubled band and 0 dB to no change', () => {
		expect(dbToLavalinkGain(0)).toBe(0);
		expect(dbToLavalinkGain(6)).toBeCloseTo(0.25, 2);
		expect(dbToLavalinkGain(-12)).toBeGreaterThan(-0.25);
		expect(dbToLavalinkGain(12)).toBeLessThan(1);
	});

	it('round-trips', () => {
		for (const db of [-12, -6, -1.5, 0, 3, 6, 12]) expect(lavalinkGainToDb(dbToLavalinkGain(db))).toBeCloseTo(db, 6);
	});
});

describe('10-band EQ over 15 Lavalink bands', () => {
	it('sends nothing for a flat curve', () => {
		expect(eqToLavalinkBands(new Array(EQ_BAND_COUNT).fill(0))).toEqual([]);
	});

	it('spreads to all 15 bands', () => {
		const bands = eqToLavalinkBands([6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0]);
		expect(bands).toHaveLength(15);
		expect(bands[0].gain).toBeCloseTo(dbToLavalinkGain(6), 6);
		expect(bands[14].gain).toBe(0);
	});

	it('recovers every built-in preset within one step', () => {
		for (const preset of BUILTIN_EQ_PRESETS) {
			const recovered = lavalinkBandsToEq(eqToLavalinkBands(preset.bands));
			recovered.forEach((db, index) => expect(Math.abs(db - preset.bands[index])).toBeLessThanOrEqual(0.5));
		}
	});
});
