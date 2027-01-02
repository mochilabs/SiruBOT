import { emptyFilterState, type PlayerFilterState } from '@sirubot/utils/audioFilters';
import { describe, expect, it } from 'vitest';
import { readFilterState, restoreFilterState, writeFilterState } from './audioFilters.ts';

const MIXER_KEY = 'mixer';

function fakeFilterManager() {
	return {
		data: { volume: 1, pluginFilters: { [MIXER_KEY]: { guildId: 'g1' } } } as Record<string, unknown>,
		filters: { nightcore: false, vaporwave: false, custom: false },
		equalizerBands: [] as { band: number; gain: number }[]
	};
}

const state = (overrides: Partial<PlayerFilterState>): PlayerFilterState => ({ ...emptyFilterState(), ...overrides });

describe('lavalink filter state', () => {
	it('keeps the mixer plugin filter while writing effects', () => {
		const manager = fakeFilterManager();
		manager.data.rotation = { rotationHz: 0.2 };
		writeFilterState(manager as never, state({ toggles: ['nightcore', 'karaoke'] }));

		expect(manager.data.pluginFilters).toEqual({ [MIXER_KEY]: { guildId: 'g1' } });
		expect(manager.data.timescale).toEqual({ speed: 1.3, pitch: 1.3, rate: 1 });
		expect(manager.data.rotation).toEqual({ rotationHz: 0 });
		expect(manager.filters.nightcore).toBe(true);
	});

	it('turns effects off by writing neutral values', () => {
		const manager = fakeFilterManager();
		writeFilterState(manager as never, state({ toggles: ['vaporwave'] }));
		writeFilterState(manager as never, emptyFilterState());

		expect(manager.data.timescale).toEqual({ speed: 1, pitch: 1, rate: 1 });
		expect(manager.data.karaoke).toEqual({ level: 0, monoLevel: 0, filterBand: 0, filterWidth: 0 });
		expect(manager.filters.vaporwave).toBe(false);
		expect(manager.equalizerBands).toEqual([]);
	});

	it('reads back effects exactly and the curve within one step', () => {
		const written = state({ toggles: ['vaporwave', 'karaoke'], eq: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0] });
		const manager = fakeFilterManager();
		writeFilterState(manager as never, written);

		const read = readFilterState(manager as never);
		expect(read.toggles).toEqual(written.toggles);
		read.eq.forEach((db, index) => expect(Math.abs(db - written.eq[index])).toBeLessThanOrEqual(0.5));
	});

	it('restores the saved state as is, including the loaded preset', () => {
		const saved = state({
			toggles: ['karaoke'],
			eq: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0],
			eqPreset: { kind: 'builtin', id: 'bass', name: '베이스', modified: false }
		});
		expect(restoreFilterState(fakeFilterManager() as never, saved)).toEqual(saved);
	});

	it('falls back to reading the filter manager for sessions saved without a state', () => {
		const manager = fakeFilterManager();
		writeFilterState(manager as never, state({ toggles: ['nightcore'] }));
		expect(restoreFilterState(manager as never, undefined).toggles).toEqual(['nightcore']);
	});

	it('reads an untouched player as empty', () => {
		expect(readFilterState(fakeFilterManager() as never)).toEqual(emptyFilterState());
	});
});
