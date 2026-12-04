import { z } from 'zod';

// Audio filter contract shared by the bot (applies it to Lavalink) and the dashboard (edits it).

export const FILTER_TOGGLES = [
	{ name: 'nightcore', label: '나이트코어', description: '고속 + 고음으로 재생해요.' },
	{ name: 'vaporwave', label: '베이퍼웨이브', description: '저속 + 저음으로 재생해요.' },
	{ name: '8d', label: '8D', description: '입체감 있는 사운드로 재생해요.' },
	{ name: 'karaoke', label: '노래방', description: '보컬을 제거하고 재생해요.' }
] as const;

export type FilterToggle = (typeof FILTER_TOGGLES)[number]['name'];

export const FILTER_TOGGLE_NAMES: readonly FilterToggle[] = FILTER_TOGGLES.map((toggle) => toggle.name);

export function isFilterToggle(value: string): value is FilterToggle {
	return (FILTER_TOGGLE_NAMES as readonly string[]).includes(value);
}

/** nightcore and vaporwave both own the timescale filter, so only the later one survives. */
export function normalizeToggles(toggles: readonly string[]): FilterToggle[] {
	const unique = [...new Set(toggles.filter(isFilterToggle))];
	const nightcore = unique.lastIndexOf('nightcore');
	const vaporwave = unique.lastIndexOf('vaporwave');
	if (nightcore === -1 || vaporwave === -1) return unique;
	const loser = nightcore > vaporwave ? 'vaporwave' : 'nightcore';
	return unique.filter((toggle) => toggle !== loser);
}

export const EQ_BAND_FREQUENCIES_HZ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_BAND_COUNT = EQ_BAND_FREQUENCIES_HZ.length;
export const EQ_DB_MIN = -12;
export const EQ_DB_MAX = 12;
export const EQ_DB_STEP = 0.5;

export const LAVALINK_EQ_FREQUENCIES_HZ = [25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000] as const;

export const FLAT_EQ: readonly number[] = Array.from({ length: EQ_BAND_COUNT }, () => 0);

export function clampEqDb(db: number): number {
	if (!Number.isFinite(db)) return 0;
	const stepped = Math.round(db / EQ_DB_STEP) * EQ_DB_STEP;
	return Math.min(EQ_DB_MAX, Math.max(EQ_DB_MIN, stepped));
}

export function normalizeEq(bands: readonly number[]): number[] {
	return Array.from({ length: EQ_BAND_COUNT }, (_, index) => clampEqDb(bands[index] ?? 0));
}

export function isFlatEq(bands: readonly number[]): boolean {
	return bands.every((db) => db === 0);
}

// Lavaplayer scales each band by (1 + 4 * gain): -0.25 mutes the band and 0.25 doubles it (+6 dB).
const LAVALINK_GAIN_MIN = -0.25;
const LAVALINK_GAIN_MAX = 1;

export function dbToLavalinkGain(db: number): number {
	const gain = (10 ** (db / 20) - 1) / 4;
	return Math.min(LAVALINK_GAIN_MAX, Math.max(LAVALINK_GAIN_MIN, gain));
}

export function lavalinkGainToDb(gain: number): number {
	const amplitude = 1 + 4 * gain;
	return amplitude <= 0 ? EQ_DB_MIN : 20 * Math.log10(amplitude);
}

function interpolateLogFrequency(sourceHz: readonly number[], values: readonly number[], targetHz: number): number {
	if (targetHz <= sourceHz[0]) return values[0];
	const last = sourceHz.length - 1;
	if (targetHz >= sourceHz[last]) return values[last];
	const upper = sourceHz.findIndex((hz) => hz >= targetHz);
	const lower = upper - 1;
	const ratio = Math.log(targetHz / sourceHz[lower]) / Math.log(sourceHz[upper] / sourceHz[lower]);
	return values[lower] + (values[upper] - values[lower]) * ratio;
}

export type LavalinkEqBand = { band: number; gain: number };

/** Spreads the 10 UI bands over Lavalink's 15 bands; a flat curve sends no bands at all. */
export function eqToLavalinkBands(bands: readonly number[]): LavalinkEqBand[] {
	const eq = normalizeEq(bands);
	if (isFlatEq(eq)) return [];
	return LAVALINK_EQ_FREQUENCIES_HZ.map((hz, band) => ({
		band,
		gain: dbToLavalinkGain(interpolateLogFrequency(EQ_BAND_FREQUENCIES_HZ, eq, hz))
	}));
}

/** Inverse of `eqToLavalinkBands`, used to recover the UI curve from a restored player. */
export function lavalinkBandsToEq(bands: readonly LavalinkEqBand[]): number[] {
	const dbByBand = LAVALINK_EQ_FREQUENCIES_HZ.map((_, index) => {
		const gain = bands.find((entry) => entry.band === index)?.gain ?? 0;
		return lavalinkGainToDb(gain);
	});
	return normalizeEq(EQ_BAND_FREQUENCIES_HZ.map((hz) => interpolateLogFrequency(LAVALINK_EQ_FREQUENCIES_HZ, dbByBand, hz)));
}

export const BUILTIN_EQ_PRESETS = [
	{ id: 'flat', label: '평탄', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{ id: 'bass', label: '베이스', bands: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0] },
	{ id: 'vocal', label: '보컬', bands: [-2, -2, -1, 0, 2, 4, 4, 2, 0, -1] },
	{ id: 'treble', label: '트레블', bands: [0, 0, 0, 0, 0, 1, 2.5, 4, 5, 6] },
	{ id: 'live', label: '라이브', bands: [-2, 0, 2, 3, 3, 3, 2, 2, 1, 0] }
] as const satisfies readonly { id: string; label: string; bands: readonly number[] }[];

export type BuiltinEqPresetId = (typeof BUILTIN_EQ_PRESETS)[number]['id'];

export function findBuiltinEqPreset(id: string): (typeof BUILTIN_EQ_PRESETS)[number] | undefined {
	return BUILTIN_EQ_PRESETS.find((preset) => preset.id === id);
}
export const EQ_PRESET_NAME_MAX_LENGTH = 32;
export const EQ_PRESET_MAX_PER_USER = 20;
export const eqPresetBandsSchema = z.array(z.number().finite()).length(EQ_BAND_COUNT).transform(normalizeEq);
export const eqPresetNameSchema = z.string().trim().min(1).max(EQ_PRESET_NAME_MAX_LENGTH);
export const userEqPresetSchema = z.object({
	id: z.string().uuid(),
	name: eqPresetNameSchema,
	bands: eqPresetBandsSchema
});
export type UserEqPreset = z.infer<typeof userEqPresetSchema>;
export const userEqPresetListSchema = z.array(userEqPresetSchema).max(EQ_PRESET_MAX_PER_USER);

export type EqPresetRef = {
	kind: 'builtin' | 'user';
	id: string;
	name: string;
	modified: boolean;
};

export type PlayerFilterState = {
	toggles: FilterToggle[];
	/** 10 values in dB, one per `EQ_BAND_FREQUENCIES_HZ`. */
	eq: number[];
	eqPreset: EqPresetRef | null;
};

export function emptyFilterState(): PlayerFilterState {
	return { toggles: [], eq: [...FLAT_EQ], eqPreset: null };
}

export function isFilterStateEmpty(state: PlayerFilterState): boolean {
	return state.toggles.length === 0 && isFlatEq(state.eq);
}
