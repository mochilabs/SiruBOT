import {
	findBuiltinEqPreset,
	normalizeEq,
	normalizeToggles,
	emptyFilterState,
	type FilterToggle,
	type PlayerFilterState
} from '@sirubot/utils/audioFilters';
import { emoji } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import type { Actor } from './actor.ts';
import { MUSIC_ACCESS_MESSAGES, type MusicAccess } from './access.ts';

export interface FilterPlayerPort {
	filterState: PlayerFilterState;
}

export interface FilterServiceDeps<P extends FilterPlayerPort> {
	access: MusicAccess;
	getPlayer(guildId: string): P | undefined;
	/** Sends the whole state to Lavalink in one filters update, keeping filters this service does not own. */
	applyFilters(player: P, state: PlayerFilterState): Promise<void>;
}

export interface FilterService {
	getState(guildId: string): PlayerFilterState | null;
	setToggles(actor: Actor, toggles: readonly string[]): Promise<PlayerFilterState>;
	toggle(actor: Actor, toggle: FilterToggle): Promise<{ state: PlayerFilterState; enabled: boolean }>;
	setEq(actor: Actor, bands: readonly number[]): Promise<PlayerFilterState>;
	applyBuiltinEqPreset(actor: Actor, presetId: string): Promise<PlayerFilterState>;
	reset(actor: Actor): Promise<PlayerFilterState>;
}

const UNKNOWN_EQ_PRESET = () => `${emoji('error')} 알 수 없는 이퀄라이저 프리셋이에요.`;

export function createFilterService<P extends FilterPlayerPort>(deps: FilterServiceDeps<P>): FilterService {
	const { access, getPlayer, applyFilters } = deps;
	// Per-guild chain so two quick edits reach Lavalink in the order they were made.
	const applyChains = new Map<string, Promise<unknown>>();

	function requirePlayer(guildId: string): P {
		const player = getPlayer(guildId);
		if (!player) throw new AppError('not_found', MUSIC_ACCESS_MESSAGES.noSong(), { ephemeral: true });
		return player;
	}

	async function update(actor: Actor, next: (current: PlayerFilterState) => PlayerFilterState): Promise<PlayerFilterState> {
		await access.authorize(actor);
		const player = requirePlayer(actor.guildId);
		const run = async (): Promise<PlayerFilterState> => {
			const state = next(player.filterState);
			await applyFilters(player, state);
			player.filterState = state;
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

	return {
		getState(guildId) {
			return getPlayer(guildId)?.filterState ?? null;
		},

		setToggles(actor, toggles) {
			return update(actor, (current) => ({ ...current, toggles: normalizeToggles(toggles) }));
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

		reset(actor) {
			return update(actor, () => emptyFilterState());
		}
	};
}
