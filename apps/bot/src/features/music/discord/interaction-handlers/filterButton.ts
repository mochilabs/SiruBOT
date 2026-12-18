import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { filterPresetOwnerId, filterView } from '../views/filter.ts';
import { filterId } from '../customIds.ts';
import { actorFromMember } from '../../application/actor.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { GUARD_MESSAGES, guardPlayerAccess } from '../utils/interactionGuards.ts';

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
		const player = await guardPlayerAccess(
			interaction,
			this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined,
			GUARD_MESSAGES.djOnlyFilter
		);
		if (!player) return;

		const { filters } = this.container;
		const state = await filters.reset(actorFromMember(interaction.member));
		const ownerId = filterPresetOwnerId(interaction.message);
		await interaction.editReply({
			components: [
				filterView({ state, presetOwner: ownerId ? { userId: ownerId, presets: await filters.listUserEqPresets(ownerId) } : undefined })
			],
			flags: [MessageFlags.IsComponentsV2]
		});
	}
}
