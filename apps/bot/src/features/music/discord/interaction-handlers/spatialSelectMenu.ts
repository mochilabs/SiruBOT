import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { SPATIAL_SOUND_IDS } from '@sirubot/utils/audioFilters';
import type { StringSelectMenuInteraction } from 'discord.js';
import { spatialId } from '../customIds.ts';
import { runSpatialAction, type SpatialAction } from '../utils/filterScreens.ts';

export default class SpatialSelectMenuHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.SelectMenu });
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		if (spatialId.decode(interaction.customId)?.action !== 'sound') return this.none();
		const sound = SPATIAL_SOUND_IDS.find((id) => id === interaction.values[0]);
		return sound ? this.some({ action: 'pick' as const, sound }) : this.none();
	}

	public async run(interaction: StringSelectMenuInteraction<'cached'>, action: SpatialAction) {
		await runSpatialAction(interaction, action);
	}
}
