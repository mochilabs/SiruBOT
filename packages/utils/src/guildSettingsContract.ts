import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from './playerLimits.js';

export const THEME_PRESETS = ['pink', 'blue', 'purple', 'green', 'orange', 'yellow'] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];
export const THEME_PRESET_DEFAULT: ThemePreset = 'pink';

export const THEME_PRESET_LABELS: Record<ThemePreset, string> = {
	pink: '분홍',
	blue: '파랑',
	purple: '보라',
	green: '초록',
	orange: '주황',
	yellow: '노랑'
};

export const THEME_PRESET_HEX: Record<ThemePreset, string> = {
	pink: '#ff85c0',
	blue: '#5b9dff',
	purple: '#a78bfa',
	green: '#4ade80',
	orange: '#ffa24d',
	yellow: '#fbd24a'
};

export function normalizeThemePreset(value: string | null | undefined): ThemePreset {
	return value && (THEME_PRESETS as readonly string[]).includes(value) ? (value as ThemePreset) : THEME_PRESET_DEFAULT;
}

export function themeEmojiName(name: string, preset: ThemePreset): string {
	return preset === THEME_PRESET_DEFAULT ? name : `${name}_${preset}`;
}

export const REPEAT_MODES = ['off', 'track', 'queue'] as const;
export type RepeatModeSetting = (typeof REPEAT_MODES)[number];
export const REPEAT_MODE_DEFAULT: RepeatModeSetting = 'off';

export function normalizeRepeatMode(value: string | null | undefined): RepeatModeSetting {
	return value && (REPEAT_MODES as readonly string[]).includes(value) ? (value as RepeatModeSetting) : REPEAT_MODE_DEFAULT;
}

export function isRepeatMode(value: string): value is RepeatModeSetting {
	return (REPEAT_MODES as readonly string[]).includes(value);
}

/** What a message in the panel channel does: play the first result, or offer a search pick. */
export const PANEL_INPUT_MODES = ['play', 'select'] as const;
export type PanelInputMode = (typeof PANEL_INPUT_MODES)[number];
export const PANEL_INPUT_MODE_DEFAULT: PanelInputMode = 'play';

export function normalizePanelInputMode(value: string | null | undefined): PanelInputMode {
	return value && (PANEL_INPUT_MODES as readonly string[]).includes(value) ? (value as PanelInputMode) : PANEL_INPUT_MODE_DEFAULT;
}

export const TTS_ANNOUNCE_MODES = ['sequential', 'parallel', 'interrupt'] as const;
export type TtsAnnounceModeSetting = (typeof TTS_ANNOUNCE_MODES)[number];
export const TTS_ANNOUNCE_MODE_DEFAULT: TtsAnnounceModeSetting = 'sequential';

export function normalizeTtsAnnounceMode(value: string | null | undefined): TtsAnnounceModeSetting {
	return value && (TTS_ANNOUNCE_MODES as readonly string[]).includes(value) ? (value as TtsAnnounceModeSetting) : TTS_ANNOUNCE_MODE_DEFAULT;
}

export const SPONSORBLOCK_SEGMENTS = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler'] as const;
export type SponsorBlockSegment = (typeof SPONSORBLOCK_SEGMENTS)[number];

export function normalizeSponsorBlockSegments(values: readonly string[]): SponsorBlockSegment[] {
	const allowed = new Set<string>(SPONSORBLOCK_SEGMENTS);
	return values.filter((value): value is SponsorBlockSegment => allowed.has(value));
}

export const MUSIC_VOLUME_RANGE = { min: MUSIC_VOLUME_MIN, max: MUSIC_VOLUME_MAX } as const;

export const TTS_VOLUME_RANGE = { min: 0, max: MUSIC_VOLUME_MAX } as const;

export const TTS_DUCK_LEVEL_RANGE = { min: 0, max: 1 } as const;

// 15s upper bound is the Lavalink mixer plugin's overlap limit.
export const CROSSFADE_MS_RANGE = { min: 500, max: 15000 } as const;

export const JTC_USER_LIMIT_RANGE = { min: 0, max: 99 } as const;

export const JTC_TEMPLATE_MAX_LENGTH = 100;

export const MIXER_SETTING_KEYS = ['silenceSkip', 'crossfadeEnabled', 'crossfadeMs', 'normalizationEnabled', 'automixEnabled'] as const;
export type MixerSettingKey = (typeof MIXER_SETTING_KEYS)[number];

export const PANEL_SETTING_KEYS = ['panelChannelId', 'panelInputMode', 'djRoleId'] as const;
export type PanelSettingKey = (typeof PANEL_SETTING_KEYS)[number];

export const MUSIC_LIVE_SETTING_KEYS = [
	'repeat',
	'related',
	'volume',
	'enableController',
	'panelLyrics',
	'sponsorBlockSegments',
	...MIXER_SETTING_KEYS
] as const;
export type MusicLiveSettingKey = (typeof MUSIC_LIVE_SETTING_KEYS)[number];

export const GUILD_SETTINGS_INVALIDATE_REASONS = ['mixer', 'panel', 'music'] as const;
export type GuildSettingsInvalidateReason = (typeof GUILD_SETTINGS_INVALIDATE_REASONS)[number];

// Channel-scoped features: a server default plus explicit per-channel on/off values.
// A channel with no value follows the server default, so channels created later follow it too.
export const CHANNEL_TOGGLE_FEATURES = ['ai', 'tts', 'emojiEnlarge', 'quote', 'embedFix', 'flight', 'musicCommands', 'commands'] as const;
export type ChannelToggleFeature = (typeof CHANNEL_TOGGLE_FEATURES)[number];

export const CHANNEL_TOGGLE_FIELDS = {
	ai: { enabled: 'aiEnabled', enabledChannelIds: 'aiEnabledChannelIds', disabledChannelIds: 'aiDisabledChannelIds' },
	tts: { enabled: 'ttsEnabled', enabledChannelIds: 'ttsEnabledChannelIds', disabledChannelIds: 'ttsDisabledChannelIds' },
	emojiEnlarge: {
		enabled: 'emojiEnlargeEnabled',
		enabledChannelIds: 'emojiEnlargeEnabledChannelIds',
		disabledChannelIds: 'emojiEnlargeDisabledChannelIds'
	},
	quote: { enabled: 'quoteEnabled', enabledChannelIds: 'quoteEnabledChannelIds', disabledChannelIds: 'quoteDisabledChannelIds' },
	embedFix: { enabled: 'embedFixEnabled', enabledChannelIds: 'embedFixEnabledChannelIds', disabledChannelIds: 'embedFixDisabledChannelIds' },
	flight: { enabled: 'flightEnabled', enabledChannelIds: 'flightEnabledChannelIds', disabledChannelIds: 'flightDisabledChannelIds' },
	musicCommands: {
		enabled: 'musicCommandsEnabled',
		enabledChannelIds: 'musicCommandsEnabledChannelIds',
		disabledChannelIds: 'musicCommandsDisabledChannelIds'
	},
	commands: { enabled: 'commandsEnabled', enabledChannelIds: 'commandsEnabledChannelIds', disabledChannelIds: 'commandsDisabledChannelIds' }
} as const satisfies Record<ChannelToggleFeature, { enabled: string; enabledChannelIds: string; disabledChannelIds: string }>;

/** Server default when a guild has no row yet (matches the Prisma column defaults). */
export const CHANNEL_TOGGLE_DEFAULT_ENABLED: Record<ChannelToggleFeature, boolean> = {
	ai: true,
	tts: false,
	emojiEnlarge: false,
	quote: false,
	embedFix: false,
	flight: false,
	musicCommands: true,
	commands: true
};

export interface ChannelToggle {
	/** Server default for channels without their own value. */
	enabled: boolean;
	/** Channels explicitly turned on. */
	enabledChannelIds: string[];
	/** Channels explicitly turned off. */
	disabledChannelIds: string[];
}

type ChannelToggleFieldNames<F extends ChannelToggleFeature> = (typeof CHANNEL_TOGGLE_FIELDS)[F];

/** The three columns that store one feature's channel toggle, keyed by their real names. */
export type ChannelToggleColumns<F extends ChannelToggleFeature> = { [K in ChannelToggleFieldNames<F>['enabled']]: boolean } & {
	[K in ChannelToggleFieldNames<F>['enabledChannelIds'] | ChannelToggleFieldNames<F>['disabledChannelIds']]: string[];
};

export function channelToggleOff(): ChannelToggle {
	return { enabled: false, enabledChannelIds: [], disabledChannelIds: [] };
}

export function defaultChannelToggle(feature: ChannelToggleFeature): ChannelToggle {
	return { enabled: CHANNEL_TOGGLE_DEFAULT_ENABLED[feature], enabledChannelIds: [], disabledChannelIds: [] };
}

/** Reads one feature's toggle from a guild row (or any object with its columns). */
export function readChannelToggle<F extends ChannelToggleFeature>(row: ChannelToggleColumns<F>, feature: F): ChannelToggle {
	const fields = CHANNEL_TOGGLE_FIELDS[feature];
	const source = row as unknown as Record<string, unknown>;
	return normalizeChannelToggle({
		enabled: source[fields.enabled] as boolean,
		enabledChannelIds: source[fields.enabledChannelIds] as string[],
		disabledChannelIds: source[fields.disabledChannelIds] as string[]
	});
}

/** The column values to write for one feature's toggle. */
export function channelToggleColumns<F extends ChannelToggleFeature>(feature: F, toggle: ChannelToggle): ChannelToggleColumns<F> {
	const fields = CHANNEL_TOGGLE_FIELDS[feature];
	const next = normalizeChannelToggle(toggle);
	return {
		[fields.enabled]: next.enabled,
		[fields.enabledChannelIds]: next.enabledChannelIds,
		[fields.disabledChannelIds]: next.disabledChannelIds
	} as ChannelToggleColumns<F>;
}

/** Removes duplicates and keeps each channel in at most one list. A channel in both lists counts as off. */
export function normalizeChannelToggle(toggle: ChannelToggle): ChannelToggle {
	const disabled = [...new Set(toggle.disabledChannelIds ?? [])];
	const disabledSet = new Set(disabled);
	const enabled = [...new Set(toggle.enabledChannelIds ?? [])].filter((id) => !disabledSet.has(id));
	return { enabled: Boolean(toggle.enabled), enabledChannelIds: enabled, disabledChannelIds: disabled };
}

/** The channel's own value, or null when it follows the server default. */
export function channelToggleValue(toggle: ChannelToggle, channelId: string): boolean | null {
	if (toggle.disabledChannelIds.includes(channelId)) return false;
	if (toggle.enabledChannelIds.includes(channelId)) return true;
	return null;
}

/** Whether the feature runs in this channel: the channel's own value, else the server default. */
export function resolveChannelToggle(toggle: ChannelToggle, channelId: string): boolean {
	return channelToggleValue(toggle, channelId) ?? toggle.enabled;
}

/** Whether the feature can run in at least one channel (default on, or some channel turned on). */
export function isChannelToggleActiveAnywhere(toggle: ChannelToggle): boolean {
	return toggle.enabled || toggle.enabledChannelIds.length > 0;
}

/**
 * Sets only this channel's value; every other channel keeps its value.
 * `null` clears the value so the channel follows the server default again.
 */
export function setChannelToggleValue(toggle: ChannelToggle, channelId: string, value: boolean | null): ChannelToggle {
	const enabledChannelIds = toggle.enabledChannelIds.filter((id) => id !== channelId);
	const disabledChannelIds = toggle.disabledChannelIds.filter((id) => id !== channelId);
	if (value === true) enabledChannelIds.push(channelId);
	if (value === false) disabledChannelIds.push(channelId);
	return normalizeChannelToggle({ enabled: toggle.enabled, enabledChannelIds, disabledChannelIds });
}

/**
 * Changes the server default. Channel values keep their meaning; values that now equal
 * the default are dropped because they no longer change anything.
 */
export function setChannelToggleDefault(toggle: ChannelToggle, enabled: boolean): ChannelToggle {
	return normalizeChannelToggle({
		enabled,
		enabledChannelIds: enabled ? [] : toggle.enabledChannelIds,
		disabledChannelIds: enabled ? toggle.disabledChannelIds : []
	});
}

/**
 * Undoes `setChannelToggleDefault(previous, …)` on the toggle as it is now: the old default and the channel values the
 * change dropped come back, and channel values set since then stay.
 */
export function restoreChannelToggleDefault(current: ChannelToggle, previous: ChannelToggle): ChannelToggle {
	const bringBack = (now: readonly string[], dropped: readonly string[], changedSince: readonly string[]) => [
		...new Set([...now, ...dropped.filter((id) => !changedSince.includes(id))])
	];
	const { enabledChannelIds, disabledChannelIds } = current;
	return normalizeChannelToggle({
		enabled: previous.enabled,
		enabledChannelIds: previous.enabled ? enabledChannelIds : bringBack(enabledChannelIds, previous.enabledChannelIds, disabledChannelIds),
		disabledChannelIds: previous.enabled ? bringBack(disabledChannelIds, previous.disabledChannelIds, enabledChannelIds) : disabledChannelIds
	});
}

/** Channel IDs that appear in both lists (an invalid update). */
export function channelToggleOverlap(enabledChannelIds: readonly string[], disabledChannelIds: readonly string[]): string[] {
	const disabled = new Set(disabledChannelIds);
	return [...new Set(enabledChannelIds.filter((id) => disabled.has(id)))];
}

/**
 * Applies a partial update over the stored toggle. A list that is not given keeps its stored
 * value, minus channels the update moves into the other list, so the lists never overlap.
 */
export function mergeChannelTogglePatch(stored: ChannelToggle, patch: Partial<ChannelToggle>): ChannelToggle {
	const enabledChannelIds = patch.enabledChannelIds ?? stored.enabledChannelIds.filter((id) => !patch.disabledChannelIds?.includes(id));
	const disabledChannelIds = patch.disabledChannelIds ?? stored.disabledChannelIds.filter((id) => !patch.enabledChannelIds?.includes(id));
	return normalizeChannelToggle({ enabled: patch.enabled ?? stored.enabled, enabledChannelIds, disabledChannelIds });
}

/**
 * For every channel-scoped feature with at least one of its columns in `data`, replaces those
 * columns with all three, merged over the stored row (or the defaults when there is no row yet).
 */
export function mergeChannelToggleColumns<T extends Record<string, unknown>>(stored: Record<string, unknown> | null, data: T): T {
	let next: Record<string, unknown> = { ...data };
	for (const feature of CHANNEL_TOGGLE_FEATURES) {
		const fields = CHANNEL_TOGGLE_FIELDS[feature];
		const enabled = data[fields.enabled] as boolean | undefined;
		const enabledChannelIds = data[fields.enabledChannelIds] as string[] | undefined;
		const disabledChannelIds = data[fields.disabledChannelIds] as string[] | undefined;
		if (enabled === undefined && enabledChannelIds === undefined && disabledChannelIds === undefined) continue;
		const base = stored ? readChannelToggle(stored as never, feature) : defaultChannelToggle(feature);
		const patch: Partial<ChannelToggle> = {};
		if (enabled !== undefined) patch.enabled = enabled;
		if (enabledChannelIds !== undefined) patch.enabledChannelIds = enabledChannelIds;
		if (disabledChannelIds !== undefined) patch.disabledChannelIds = disabledChannelIds;
		next = { ...next, ...channelToggleColumns(feature, mergeChannelTogglePatch(base, patch)) };
	}
	return next as T;
}
