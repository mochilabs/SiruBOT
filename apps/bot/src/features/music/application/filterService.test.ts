import { emptyFilterState, type PlayerFilterState } from '@sirubot/utils/audioFilters';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import type { MusicAccess } from './access.ts';
import type { Actor } from './actor.ts';
import { createFilterService, type FilterPlayerPort } from './filterService.ts';

const actor: Actor = {
	guildId: 'guild',
	userId: 'user',
	voiceChannelId: 'vc',
	isAdministrator: false,
	canManageGuild: false,
	roleIds: new Set<string>(),
	humansInVoiceChannel: 1
};

function harness(options: { player?: FilterPlayerPort | null; denied?: AppError; applyFilters?: (state: PlayerFilterState) => Promise<void> } = {}) {
	const player = options.player === undefined ? { filterState: emptyFilterState() } : options.player;
	const authorize = vi.fn<MusicAccess['authorize']>(async () => {
		if (options.denied) throw options.denied;
	});
	const applyFilters = vi.fn(async (_player: FilterPlayerPort, state: PlayerFilterState) => options.applyFilters?.(state));
	const userUpsert = vi.fn();
	const presetFindMany = vi.fn().mockResolvedValue([]);
	const presetFindFirst = vi.fn();
	const presetCount = vi.fn();
	const presetCreate = vi.fn();
	const presetUpdate = vi.fn();
	const presetDeleteMany = vi.fn();
	const rowLock = vi.fn();
	const presetDelegate = {
		findMany: presetFindMany,
		findFirst: presetFindFirst,
		count: presetCount,
		create: presetCreate,
		update: presetUpdate,
		deleteMany: presetDeleteMany
	};
	const service = createFilterService({
		access: { authorize },
		getPlayer: () => player ?? undefined,
		applyFilters,
		applySpatial: vi.fn(async () => undefined),
		db: {
			user: { upsert: userUpsert } as never,
			userEqPreset: presetDelegate as never,
			$transaction: vi.fn(async (run: (tx: unknown) => unknown) =>
				run({ user: { upsert: userUpsert }, userEqPreset: presetDelegate, $queryRaw: rowLock })
			) as never
		}
	});
	return {
		service,
		player,
		authorize,
		applyFilters,
		rowLock,
		userUpsert,
		presetFindMany,
		presetFindFirst,
		presetCount,
		presetCreate,
		presetUpdate,
		presetDeleteMany
	};
}

describe('filter service', () => {
	it('toggles an effect on and off and sends the whole state each time', async () => {
		const { service, player, applyFilters } = harness();

		expect((await service.toggle(actor, 'nightcore')).enabled).toBe(true);
		expect(player?.filterState.toggles).toEqual(['nightcore']);
		expect((await service.toggle(actor, 'nightcore')).enabled).toBe(false);
		expect(player?.filterState.toggles).toEqual([]);
		expect(applyFilters).toHaveBeenCalledTimes(2);
	});

	it('keeps only the later of nightcore and vaporwave', async () => {
		const { service } = harness();
		await service.toggle(actor, 'nightcore');
		const { state } = await service.toggle(actor, 'vaporwave');
		expect(state.toggles).toEqual(['vaporwave']);
	});

	it('marks a loaded preset as modified once the curve is edited', async () => {
		const { service } = harness();
		const loaded = await service.applyBuiltinEqPreset(actor, 'bass');
		expect(loaded.eqPreset).toEqual({ kind: 'builtin', id: 'bass', name: '베이스', modified: false });

		const edited = await service.setEq(actor, [13, 1.26, 0, 0, 0, 0, 0, 0, 0, -20]);
		expect(edited.eq).toEqual([12, 1.5, 0, 0, 0, 0, 0, 0, 0, -12]);
		expect(edited.eqPreset?.modified).toBe(true);
	});

	it('rejects an unknown preset without touching the player', async () => {
		const { service, applyFilters } = harness();
		await expect(service.applyBuiltinEqPreset(actor, 'boom')).rejects.toBeInstanceOf(AppError);
		expect(applyFilters).not.toHaveBeenCalled();
	});

	it('resets effects and equalizer together', async () => {
		const { service } = harness();
		await service.toggle(actor, 'nightcore');
		await service.applyBuiltinEqPreset(actor, 'vocal');
		expect(await service.reset(actor)).toEqual(emptyFilterState());
	});

	it('keeps the old state when Lavalink rejects the update', async () => {
		const { service, player } = harness({ applyFilters: async () => Promise.reject(new Error('node down')) });
		await expect(service.toggle(actor, 'karaoke')).rejects.toThrow('node down');
		expect(player?.filterState).toEqual(emptyFilterState());
	});

	it('applies edits in the order they were made', async () => {
		const sent: string[][] = [];
		let releaseFirst!: () => void;
		const firstSent = new Promise<void>((resolve) => (releaseFirst = resolve));
		const { service, player } = harness({
			applyFilters: async (state) => {
				if (sent.length === 0) {
					sent.push(state.toggles);
					await firstSent;
					return;
				}
				sent.push(state.toggles);
			}
		});

		const first = service.setToggles(actor, ['nightcore']);
		const second = service.toggle(actor, 'karaoke');
		releaseFirst();
		await Promise.all([first, second]);

		expect(sent).toEqual([['nightcore'], ['nightcore', 'karaoke']]);
		expect(player?.filterState.toggles).toEqual(['nightcore', 'karaoke']);
	});

	it('requires access and a player', async () => {
		const denied = new AppError('forbidden', 'nope', { ephemeral: true });
		await expect(harness({ denied }).service.reset(actor)).rejects.toBe(denied);
		await expect(harness({ player: null }).service.reset(actor)).rejects.toBeInstanceOf(AppError);
	});
	it('enforces ownership and the per-user preset limit', async () => {
		const { service, presetFindFirst, presetCount, presetCreate, presetUpdate, presetDeleteMany, userUpsert } = harness();
		presetFindFirst.mockResolvedValue(null);
		await expect(service.applyUserEqPreset(actor, 'foreign-preset')).rejects.toBeInstanceOf(AppError);
		presetFindFirst.mockResolvedValueOnce({ id: 'owned', name: 'x', bands: Array(10).fill(0) });
		presetUpdate.mockResolvedValue({ id: 'owned', name: 'renamed', bands: Array(10).fill(1) });
		await expect(service.saveUserEqPreset(actor, { id: 'owned', name: 'renamed', bands: Array(10).fill(1) })).resolves.toMatchObject({
			id: 'owned'
		});
		presetCount.mockResolvedValue(20);
		await expect(service.saveUserEqPreset(actor, { name: 'extra', bands: Array(10).fill(0) })).rejects.toBeInstanceOf(AppError);
		expect(userUpsert).toHaveBeenCalledTimes(2);
		expect(presetCreate).not.toHaveBeenCalled();
		presetDeleteMany.mockResolvedValue({ count: 0 });
		await expect(service.deleteUserEqPreset(actor, 'foreign-preset')).rejects.toBeInstanceOf(AppError);
		expect(presetFindFirst).toHaveBeenCalledWith({ where: { id: 'foreign-preset', userId: actor.userId } });
		expect(presetDeleteMany).toHaveBeenCalledWith({ where: { id: 'foreign-preset', userId: actor.userId } });
	});

	it('locks the user row before counting presets', async () => {
		const { service, rowLock, presetCount, presetCreate } = harness();
		presetCount.mockResolvedValue(0);
		presetCreate.mockResolvedValue({ id: 'new', name: 'x', bands: Array(10).fill(0) });
		await service.saveUserEqPreset(actor, { name: 'x', bands: Array(10).fill(0) });
		expect(rowLock.mock.invocationCallOrder[0]).toBeLessThan(presetCount.mock.invocationCallOrder[0]!);
	});

	it('refreshes the active preset reference when it is overwritten or deleted', async () => {
		const bands = Array(10).fill(2);
		const player: FilterPlayerPort = {
			filterState: { toggles: [], eq: bands, eqPreset: { kind: 'user', id: 'owned', name: 'old', modified: true } }
		};
		const { service, presetFindFirst, presetUpdate, presetDeleteMany } = harness({ player });
		presetFindFirst.mockResolvedValue({ id: 'owned' });
		presetUpdate.mockResolvedValue({ id: 'owned', name: 'new', bands });
		await service.saveUserEqPreset(actor, { id: 'owned', name: 'new', bands });
		expect(player.filterState.eqPreset).toEqual({ kind: 'user', id: 'owned', name: 'new', modified: false });
		presetDeleteMany.mockResolvedValue({ count: 1 });
		await service.deleteUserEqPreset(actor, 'owned');
		expect(player.filterState.eqPreset).toBeNull();
		expect(player.filterState.eq).toEqual(bands);
	});
});
