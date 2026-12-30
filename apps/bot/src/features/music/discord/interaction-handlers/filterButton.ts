import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { filterId } from '../customIds.ts';
import { actorFromMember } from '../../application/actor.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { showFilters } from '../utils/filterScreens.ts';
import { guardPlayerAccess } from '../utils/interactionGuards.ts';

export default class FilterInteractionHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.Button
		});
	}

	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		if (filterId.decode(interaction.customId)?.action !== 'reset') return this.none();
		return this.some();
	}

	public async run(interaction: ButtonInteraction<'cached'>) {
		await interaction.deferUpdate();
		const player = await guardPlayerAccess(interaction, this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined, {
			dj: true
		});
		if (!player) return;

		await showFilters(interaction, await this.container.filters.reset(actorFromMember(interaction.member)));
	}
}
