import { container } from '@sapphire/framework';
import type { PlayerFilterState, SpatialAudioState } from '@sirubot/utils/audioFilters';
import { MessageFlags, type ButtonInteraction, type ContainerBuilder, type StringSelectMenuInteraction } from 'discord.js';
import { actorFromMember } from '../../application/actor.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { MixerRequestError } from '../../lavalink/mixerProtocol.ts';
import { spatialId } from '../customIds.ts';
import { filterPresetOwnerId, filterView } from '../views/filter.ts';
import { spatialFailedView, spatialUnsupportedView, spatialView } from '../views/spatial.ts';
import { guardPlayerAccess } from './interactionGuards.ts';

type FilterInteraction = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;

/** 메뉴에서 고른 소리도 `pick`으로 바꿔 받아요. */
export type SpatialAction = Exclude<NonNullable<ReturnType<typeof spatialId.decode>>, { action: 'sound' }>;

const show = (interaction: FilterInteraction, view: ContainerBuilder) =>
	interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2] });

export async function showFilters(interaction: FilterInteraction, state: PlayerFilterState): Promise<void> {
	const ownerId = filterPresetOwnerId(interaction.message);
	const presetOwner = ownerId ? { userId: ownerId, presets: await container.filters.listUserEqPresets(ownerId) } : undefined;
	await show(interaction, filterView({ state, presetOwner }));
}

function spatialChange(action: Exclude<SpatialAction, { action: 'open' | 'back' }>): { change: Partial<SpatialAudioState>; id: string } {
	switch (action.action) {
		case 'on':
			return { change: { enabled: true }, id: spatialId.encode('on') };
		case 'off':
			return { change: { enabled: false }, id: spatialId.encode('off') };
		case 'pick':
			return { change: { enabled: true, sound: action.sound }, id: spatialId.encode('pick', { sound: action.sound }) };
		case 'level':
			return { change: { enabled: true, level: action.level }, id: spatialId.encode('level', { level: action.level }) };
	}
}

export async function runSpatialAction(interaction: FilterInteraction, action: SpatialAction): Promise<void> {
	await interaction.deferUpdate();
	const { audio, filters, mixerService, logger } = container;
	const player = await guardPlayerAccess(interaction, audio.getPlayer(interaction.guildId) as CustomPlayer | undefined, { dj: true });
	if (!player) return;
	if (action.action === 'back') {
		await showFilters(interaction, player.filterState);
		return;
	}

	const step = action.action === 'open' ? null : spatialChange(action);
	let view: ContainerBuilder;
	try {
		if (step) view = spatialView((await filters.setSpatial(actorFromMember(interaction.member), step.change)).spatial);
		else view = (await mixerService.supportsSpatial(player)) ? spatialView(player.filterState.spatial) : spatialUnsupportedView();
	} catch (error) {
		if (!(error instanceof MixerRequestError)) throw error;
		logger.warn(`[mixer] 공간 음향 요청 실패 (guild ${interaction.guildId}): ${error.message}`);
		view = spatialFailedView(step?.id ?? spatialId.encode('open'));
	}
	await show(interaction, view);
}
