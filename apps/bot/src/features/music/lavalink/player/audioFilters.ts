import {
	emptyFilterState,
	normalizeEq,
	eqToLavalinkBands,
	lavalinkBandsToEq,
	normalizeToggles,
	parseSpatialAudio,
	type FilterToggle,
	type PlayerFilterState
} from '@sirubot/utils/audioFilters';
import type { Player } from 'lavalink-client';

type FilterManager = Player['filterManager'];

const NEUTRAL_TIMESCALE = { speed: 1, pitch: 1, rate: 1 };
const NIGHTCORE_TIMESCALE = { speed: 1.3, pitch: 1.3, rate: 1 };
const VAPORWAVE_TIMESCALE = { speed: 0.8, pitch: 0.8, rate: 1 };
const ROTATION_8D_HZ = 0.2;
const KARAOKE_ON = { level: 1, monoLevel: 1, filterBand: 220, filterWidth: 100 };
const KARAOKE_OFF = { level: 0, monoLevel: 0, filterBand: 0, filterWidth: 0 };

/**
 * Writes the state into the filter manager without sending it. Filters this state does not own
 * (the mixer's plugin filter, volume) stay as they are, which `resetFilters()` would not do.
 */
export function writeFilterState(filterManager: FilterManager, state: PlayerFilterState): void {
	const toggles = new Set(state.toggles);
	const timescale = toggles.has('nightcore') ? NIGHTCORE_TIMESCALE : toggles.has('vaporwave') ? VAPORWAVE_TIMESCALE : NEUTRAL_TIMESCALE;
	filterManager.data = {
		...filterManager.data,
		timescale: { ...timescale },
		rotation: { rotationHz: toggles.has('8d') ? ROTATION_8D_HZ : 0 },
		karaoke: { ...(toggles.has('karaoke') ? KARAOKE_ON : KARAOKE_OFF) }
	};
	filterManager.filters.nightcore = toggles.has('nightcore');
	filterManager.filters.vaporwave = toggles.has('vaporwave');
	filterManager.filters.custom = false;
	filterManager.equalizerBands = eqToLavalinkBands(state.eq);
}

export async function applyFilterState(player: Player, state: PlayerFilterState): Promise<void> {
	writeFilterState(player.filterManager, state);
	await player.filterManager.applyPlayerFilters();
}

function sameTimescale(a: { speed?: number; pitch?: number } | undefined, b: { speed: number; pitch: number }): boolean {
	return a !== undefined && Math.abs((a.speed ?? 1) - b.speed) < 0.01 && Math.abs((a.pitch ?? 1) - b.pitch) < 0.01;
}

/** Rebuilds the state from what Lavalink holds, for players recreated from a saved session. */
export function readFilterState(filterManager: FilterManager): PlayerFilterState {
	const data = filterManager.data ?? {};
	const toggles: FilterToggle[] = [];
	if (sameTimescale(data.timescale, NIGHTCORE_TIMESCALE)) toggles.push('nightcore');
	if (sameTimescale(data.timescale, VAPORWAVE_TIMESCALE)) toggles.push('vaporwave');
	if ((data.rotation?.rotationHz ?? 0) !== 0) toggles.push('8d');
	if ((data.karaoke?.level ?? 0) !== 0) toggles.push('karaoke');
	const bands = filterManager.equalizerBands ?? [];
	return {
		...emptyFilterState(),
		toggles: normalizeToggles(toggles),
		eq: bands.length > 0 ? lavalinkBandsToEq(bands) : emptyFilterState().eq
	};
}

/** Prefers the state saved with the session; sessions saved before it existed fall back to `readFilterState`. */
export function restoreFilterState(filterManager: FilterManager, saved: PlayerFilterState | undefined): PlayerFilterState {
	if (!saved || !Array.isArray(saved.toggles) || !Array.isArray(saved.eq)) return readFilterState(filterManager);
	const spatial = parseSpatialAudio(saved.spatial);
	return {
		toggles: normalizeToggles(saved.toggles),
		eq: normalizeEq(saved.eq),
		eqPreset: saved.eqPreset ?? null,
		...(spatial ? { spatial } : {})
	};
}
