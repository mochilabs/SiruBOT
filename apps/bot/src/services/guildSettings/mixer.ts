import { transitionFlags, type TransitionMode } from '@sirubot/utils/mixerTransition';
import type { Prisma } from '@sirubot/prisma';
import { CROSSFADE_MS_RANGE } from '@sirubot/utils/guildSettingsContract';
import type { GuildSettingsStore } from './store.ts';
import type { MixerSettings } from './types.ts';

export async function getMixerSettings(store: GuildSettingsStore, guildId: string): Promise<MixerSettings> {
	const guild = await store.getGuild(guildId);
	return {
		silenceSkip: guild.silenceSkip,
		crossfadeEnabled: guild.crossfadeEnabled,
		crossfadeMs: guild.crossfadeMs,
		normalizationEnabled: guild.normalizationEnabled,
		automixEnabled: guild.automixEnabled
	};
}

export async function setSilenceSkip(store: GuildSettingsStore, guildId: string, enabled: boolean) {
	const guild = await store.upsertField(guildId, 'silenceSkip', enabled);
	return guild.silenceSkip;
}

export async function setNormalization(store: GuildSettingsStore, guildId: string, enabled: boolean) {
	const guild = await store.upsertField(guildId, 'normalizationEnabled', enabled);
	return guild.normalizationEnabled;
}

export async function setCrossfadeDuration(store: GuildSettingsStore, guildId: string, seconds: number): Promise<MixerSettings> {
	if (!Number.isFinite(seconds) || seconds < CROSSFADE_MS_RANGE.min / 1000 || seconds > CROSSFADE_MS_RANGE.max / 1000) {
		throw new RangeError('겹치는 시간은 0.5~15초로 입력해 주세요.');
	}
	await store.upsertField(guildId, 'crossfadeMs', Math.round(seconds * 1000));
	return getMixerSettings(store, guildId);
}

export async function setCrossfade(store: GuildSettingsStore, guildId: string, enabled: boolean, durationMs?: number) {
	const clamped = durationMs === undefined ? undefined : Math.round(Math.min(CROSSFADE_MS_RANGE.max, Math.max(CROSSFADE_MS_RANGE.min, durationMs)));
	const guild = await store.getGuild(guildId);
	const data: Prisma.GuildUpdateInput = { crossfadeEnabled: enabled };
	if (!enabled) data.automixEnabled = false;
	if (clamped !== undefined) data.crossfadeMs = clamped;
	const updated = await store.updateRow(guild.id, data);
	store.updateCache(updated);
	return { crossfadeEnabled: updated.crossfadeEnabled, crossfadeMs: updated.crossfadeMs };
}

export async function setTransitionMode(store: GuildSettingsStore, guildId: string, mode: TransitionMode): Promise<MixerSettings> {
	const guild = await store.getGuild(guildId);
	const updated = await store.updateRow(guild.id, transitionFlags(mode));
	store.updateCache(updated);
	return getMixerSettings(store, guildId);
}
