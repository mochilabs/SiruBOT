import { z } from 'zod';

// Audio filter contract shared by the bot (applies it to Lavalink) and the dashboard (edits it).

export const FILTER_TOGGLES = [
	{ name: 'nightcore', label: '나이트코어', description: '빠른 속도, 높은 음정' },
	{ name: 'vaporwave', label: '베이퍼웨이브', description: '느린 속도, 낮은 음정' },
	{ name: '8d', label: '8D', description: '입체감 있는 사운드' },
	{ name: 'karaoke', label: '노래방', description: '보컬 제거' }
] as const;

/** 8D is offered on the dashboard only. */
export const BOT_FILTER_TOGGLES = FILTER_TOGGLES.filter((toggle) => toggle.name !== '8d');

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

// `id` is the HRTF name the mixer plugin accepts. The first sound is the default.
export const SPATIAL_SOUNDS = [
	{ id: 'natural', label: '내추럴', description: '원래 음색을 살리면서 악기를 넓게 펼쳐요' },
	{ id: 'vivid', label: '비비드', description: '내추럴보다 더 넓고 고음이 밝아요' },
	{ id: 'aura', label: '아우라', description: '원음은 그대로 두고 높이감과 울림을 더해요' },
	{ id: 'lounge', label: '라운지', description: '조용한 감상실에서 스피커로 듣는 느낌이에요' },
	{ id: 'room', label: '룸', description: '울림이 있는 방에서 스피커로 듣는 느낌이에요' },
	{ id: 'direct', label: '다이렉트', description: '방 울림 없이 또렷해요' },
	{ id: 'compact', label: '컴팩트', description: '방 울림 없이 또렷해요. 다이렉트가 귀에 안 맞을 때 좋아요' }
] as const;
export const SPATIAL_SOUND_IDS = SPATIAL_SOUNDS.map((sound) => sound.id);
export type SpatialSoundId = (typeof SPATIAL_SOUNDS)[number]['id'];

export const SPATIAL_LEVELS = [
	{ id: 'weak', label: '약하게', intensity: 0.4 },
	{ id: 'normal', label: '보통', intensity: 0.7 },
	{ id: 'strong', label: '강하게', intensity: 1 }
] as const;
export const SPATIAL_LEVEL_IDS = SPATIAL_LEVELS.map((level) => level.id);
export type SpatialLevelId = (typeof SPATIAL_LEVELS)[number]['id'];

export const spatialAudioSchema = z.object({
	enabled: z.boolean(),
	sound: z.enum(SPATIAL_SOUND_IDS),
	level: z.enum(SPATIAL_LEVEL_IDS)
});
/** Keeps the last sound and level while it is off, so turning it on again brings them back. */
export type SpatialAudioState = z.infer<typeof spatialAudioSchema>;

export const DEFAULT_SPATIAL_AUDIO: SpatialAudioState = { enabled: false, sound: 'natural', level: 'normal' };

/** What a client may change. An empty change is refused. */
export const spatialAudioChangeSchema = spatialAudioSchema
	.partial()
	.strict()
	.refine((change) => Object.values(change).some((value) => value !== undefined), { message: '바꿀 공간 음향 값을 지정해 주세요.' });

export function parseSpatialAudio(value: unknown): SpatialAudioState | undefined {
	return spatialAudioSchema.safeParse(value).data;
}

export type PlayerFilterState = {
	toggles: FilterToggle[];
	/** 10 values in dB, one per `EQ_BAND_FREQUENCIES_HZ`. */
	eq: number[];
	eqPreset: EqPresetRef | null;
	/** Missing until someone uses it. The mixer plugin applies it, not Lavalink's filters. */
	spatial?: SpatialAudioState;
};

export function emptyFilterState(): PlayerFilterState {
	return { toggles: [], eq: [...FLAT_EQ], eqPreset: null };
}

export function isFilterStateEmpty(state: PlayerFilterState): boolean {
	return state.toggles.length === 0 && isFlatEq(state.eq) && !state.spatial?.enabled;
}
