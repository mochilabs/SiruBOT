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
	const service = createFilterService({
		access: { authorize },
		getPlayer: () => player ?? undefined,
		applyFilters
	});
	return { service, player, authorize, applyFilters };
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

		const edited = await service.setEq(actor, [7, 1.26, 0, 0, 0, 0, 0, 0, 0, -20]);
		expect(edited.eq).toEqual([6, 1.5, 0, 0, 0, 0, 0, 0, 0, -12]);
		expect(edited.eqPreset?.modified).toBe(true);
	});

	it('rejects an unknown preset without touching the player', async () => {
		const { service, applyFilters } = harness();
		await expect(service.applyBuiltinEqPreset(actor, 'boom')).rejects.toBeInstanceOf(AppError);
		expect(applyFilters).not.toHaveBeenCalled();
	});

	it('resets effects and equalizer together', async () => {
		const { service } = harness();
		await service.toggle(actor, '8d');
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

		const first = service.setToggles(actor, ['8d']);
		const second = service.toggle(actor, 'karaoke');
		releaseFirst();
		await Promise.all([first, second]);

		expect(sent).toEqual([['8d'], ['8d', 'karaoke']]);
		expect(player?.filterState.toggles).toEqual(['8d', 'karaoke']);
	});

	it('requires access and a player', async () => {
		const denied = new AppError('forbidden', 'nope', { ephemeral: true });
		await expect(harness({ denied }).service.reset(actor)).rejects.toBe(denied);
		await expect(harness({ player: null }).service.reset(actor)).rejects.toBeInstanceOf(AppError);
	});
});
