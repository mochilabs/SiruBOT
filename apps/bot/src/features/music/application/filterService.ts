import {
	eqPresetBandsSchema,
	eqPresetNameSchema,
	EQ_PRESET_MAX_PER_USER,
	normalizeEq,
	normalizeToggles,
	BOT_FILTER_TOGGLES,
	DEFAULT_SPATIAL_AUDIO,
	emptyFilterState,
	findBuiltinEqPreset,
	type FilterToggle,
	type PlayerFilterState,
	type SpatialAudioState,
	type UserEqPreset
} from '@sirubot/utils/audioFilters';
import { emoji } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import type { PrismaClient } from '@sirubot/prisma';
import type { Actor } from './actor.ts';
import { MUSIC_ACCESS_MESSAGES, type MusicAccess } from './access.ts';
export interface FilterPlayerPort {
	filterState: PlayerFilterState;
}

export interface FilterServiceDeps<P extends FilterPlayerPort> {
	access: MusicAccess;
	getPlayer(guildId: string): P | undefined;
	applyFilters(player: P, state: PlayerFilterState): Promise<void>;
	applySpatial(player: P, spatial: SpatialAudioState): Promise<void>;
	onApplied?(player: P): void;
	db: Pick<PrismaClient, 'user' | 'userEqPreset' | '$transaction'>;
}

export interface FilterService {
	getState(guildId: string): PlayerFilterState | null;
	setToggles(actor: Actor, toggles: readonly string[]): Promise<PlayerFilterState>;
	/** Sets the effects the bot's menu offers and keeps the ones only the dashboard can turn on. */
	setMenuToggles(actor: Actor, toggles: readonly string[]): Promise<PlayerFilterState>;
	toggle(actor: Actor, toggle: FilterToggle): Promise<{ state: PlayerFilterState; enabled: boolean }>;
	setEq(actor: Actor, bands: readonly number[]): Promise<PlayerFilterState>;
	applyBuiltinEqPreset(actor: Actor, presetId: string): Promise<PlayerFilterState>;
	applyUserEqPreset(actor: Actor, presetId: string): Promise<PlayerFilterState>;
	listUserEqPresets(userId: string): Promise<UserEqPreset[]>;
	saveUserEqPreset(actor: Actor, input: { id?: string; name: string; bands: readonly number[] }): Promise<UserEqPreset>;
	deleteUserEqPreset(actor: Actor, presetId: string): Promise<void>;
	setSpatial(actor: Actor, change: Partial<SpatialAudioState>): Promise<PlayerFilterState>;
	reset(actor: Actor): Promise<PlayerFilterState>;
}

const UNKNOWN_EQ_PRESET = () => `${emoji('error')} 알 수 없는 이퀄라이저 프리셋이에요.`;

export function createFilterService<P extends FilterPlayerPort>(deps: FilterServiceDeps<P>): FilterService {
	const { access, getPlayer, applyFilters, applySpatial, db } = deps;
	// Per-guild chain so two quick edits reach Lavalink in the order they were made.
	const applyChains = new Map<string, Promise<unknown>>();

	function requirePlayer(guildId: string): P {
		const player = getPlayer(guildId);
		if (!player) throw new AppError('not_found', MUSIC_ACCESS_MESSAGES.noSong(), { ephemeral: true });
		return player;
	}

	async function update(
		actor: Actor,
		next: (current: PlayerFilterState) => PlayerFilterState | Promise<PlayerFilterState>
	): Promise<PlayerFilterState> {
		await access.authorize(actor);
		const player = requirePlayer(actor.guildId);
		const run = async (): Promise<PlayerFilterState> => {
			const current = player.filterState;
			const state = await next(current);
			if (state.spatial !== current.spatial && (state.spatial?.enabled || current.spatial?.enabled)) {
				await applySpatial(player, state.spatial ?? { ...current.spatial!, enabled: false });
				player.filterState = { ...current, spatial: state.spatial };
			}
			if (state.toggles !== current.toggles || state.eq !== current.eq) await applyFilters(player, state);
			player.filterState = state;
			deps.onApplied?.(player);
			return state;
		};
		const previous = applyChains.get(actor.guildId) ?? Promise.resolve();
		const result = previous.catch(() => null).then(run);
		applyChains.set(actor.guildId, result);
		try {
			return await result;
		} finally {
			if (applyChains.get(actor.guildId) === result) applyChains.delete(actor.guildId);
		}
	}

	function toPreset(row: { id: string; name: string; bands: unknown }): UserEqPreset {
		return { id: row.id, name: row.name, bands: eqPresetBandsSchema.parse(row.bands) };
	}

	// Presets are edited outside the player, so a player showing the edited preset gets its label and modified flag refreshed.
	function syncActivePresetRef(guildId: string, presetId: string, saved: UserEqPreset | null): void {
		const player = getPlayer(guildId);
		const ref = player?.filterState.eqPreset;
		if (!player || ref?.kind !== 'user' || ref.id !== presetId) return;
		const eq = player.filterState.eq;
		player.filterState = {
			...player.filterState,
			eqPreset: saved ? { ...ref, name: saved.name, modified: saved.bands.some((band, index) => band !== eq[index]) } : null
		};
		deps.onApplied?.(player);
	}

	async function listUserEqPresets(userId: string): Promise<UserEqPreset[]> {
		const rows = await db.userEqPreset.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
		return rows.map(toPreset);
	}

	async function saveUserEqPreset(actor: Actor, input: { id?: string; name: string; bands: readonly number[] }): Promise<UserEqPreset> {
		const name = eqPresetNameSchema.parse(input.name);
		const bands = eqPresetBandsSchema.parse(input.bands);
		const saved = await db.$transaction(async (tx) => {
			await tx.user.upsert({ where: { id: actor.userId }, create: { id: actor.userId }, update: {} });
			// Row lock serializes saves for one user across bot processes, so the count check below cannot race.
			await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${actor.userId} FOR UPDATE`;
			if (input.id) {
				const owned = await tx.userEqPreset.findFirst({ where: { id: input.id, userId: actor.userId } });
				if (!owned) throw new AppError('not_found', UNKNOWN_EQ_PRESET(), { ephemeral: true });
				return toPreset(await tx.userEqPreset.update({ where: { id: input.id }, data: { name, bands } }));
			}
			const count = await tx.userEqPreset.count({ where: { userId: actor.userId } });
			if (count >= EQ_PRESET_MAX_PER_USER) {
				throw new AppError('invalid_input', `내 EQ 프리셋은 최대 ${EQ_PRESET_MAX_PER_USER}개까지 저장할 수 있어요.`, { ephemeral: true });
			}
			return toPreset(await tx.userEqPreset.create({ data: { userId: actor.userId, name, bands } }));
		});
		if (input.id) syncActivePresetRef(actor.guildId, saved.id, saved);
		return saved;
	}

	async function deleteUserEqPreset(actor: Actor, presetId: string): Promise<void> {
		const result = await db.userEqPreset.deleteMany({ where: { id: presetId, userId: actor.userId } });
		if (!result.count) throw new AppError('not_found', UNKNOWN_EQ_PRESET(), { ephemeral: true });
		syncActivePresetRef(actor.guildId, presetId, null);
	}

	return {
		getState(guildId) {
			return getPlayer(guildId)?.filterState ?? null;
		},

		setToggles(actor, toggles) {
			return update(actor, (current) => ({ ...current, toggles: normalizeToggles(toggles) }));
		},

		setMenuToggles(actor, toggles) {
			return update(actor, (current) => {
				const hidden = current.toggles.filter((name) => !BOT_FILTER_TOGGLES.some((toggle) => toggle.name === name));
				return { ...current, toggles: normalizeToggles([...hidden, ...toggles]) };
			});
		},

		async toggle(actor, toggle) {
			let enabled = false;
			const state = await update(actor, (current) => {
				enabled = !current.toggles.includes(toggle);
				const toggles = enabled ? [...current.toggles, toggle] : current.toggles.filter((name) => name !== toggle);
				return { ...current, toggles: normalizeToggles(toggles) };
			});
			return { state, enabled };
		},

		setEq(actor, bands) {
			return update(actor, (current) => ({
				...current,
				eq: normalizeEq(bands),
				eqPreset: current.eqPreset ? { ...current.eqPreset, modified: true } : null
			}));
		},

		applyBuiltinEqPreset(actor, presetId) {
			const preset = findBuiltinEqPreset(presetId);
			if (!preset) return Promise.reject(new AppError('invalid_input', UNKNOWN_EQ_PRESET(), { ephemeral: true }));
			return update(actor, (current) => ({
				...current,
				eq: normalizeEq(preset.bands),
				eqPreset: { kind: 'builtin', id: preset.id, name: preset.label, modified: false }
			}));
		},

		applyUserEqPreset(actor, presetId) {
			return update(actor, async (current) => {
				const row = await db.userEqPreset.findFirst({ where: { id: presetId, userId: actor.userId } });
				if (!row) throw new AppError('not_found', UNKNOWN_EQ_PRESET(), { ephemeral: true });
				const preset = toPreset(row);
				return { ...current, eq: preset.bands, eqPreset: { kind: 'user', id: preset.id, name: preset.name, modified: false } };
			});
		},
		listUserEqPresets,
		saveUserEqPreset,
		deleteUserEqPreset,
		setSpatial(actor, change) {
			return update(actor, (current) => ({ ...current, spatial: { ...DEFAULT_SPATIAL_AUDIO, ...current.spatial, ...change } }));
		},
		reset(actor) {
			return update(actor, () => emptyFilterState());
		}
	};
}
