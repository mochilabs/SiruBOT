import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type StringSelectMenuInteraction } from 'discord.js';
import { filterView } from '../views/filter.ts';
import { filterId } from '../customIds.ts';
import { actorFromMember } from '../../application/actor.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { GUARD_MESSAGES, guardPlayerAccess } from '../utils/interactionGuards.ts';

export default class FilterInteractionHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.SelectMenu
		});
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const action = filterId.decode(interaction.customId)?.action;
		if (action !== 'select' && action !== 'eq') return this.none();
		return this.some(action);
	}

	public async run(interaction: StringSelectMenuInteraction<'cached'>, action: 'select' | 'eq') {
		const player = await guardPlayerAccess(
			interaction,
			this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined,
			GUARD_MESSAGES.djOnlyFilter
		);
		if (!player) return;

		const actor = actorFromMember(interaction.member);
		const state =
			action === 'eq'
				? await this.container.filters.applyBuiltinEqPreset(actor, interaction.values[0] ?? '')
				: await this.container.filters.setToggles(actor, interaction.values);

		await interaction.update({
			components: [filterView({ state })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}
}
