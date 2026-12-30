import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { spatialId } from '../customIds.ts';
import { runSpatialAction, type SpatialAction } from '../utils/filterScreens.ts';

export default class SpatialButtonHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.Button });
	}

	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = spatialId.decode(interaction.customId);
		return decoded && decoded.action !== 'sound' ? this.some(decoded) : this.none();
	}

	public async run(interaction: ButtonInteraction<'cached'>, action: SpatialAction) {
		await runSpatialAction(interaction, action);
	}
}
