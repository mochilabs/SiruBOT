import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { panelId } from '../customIds.ts';
import { openPlaylistPanel } from '../managers/playlistSession.ts';

export default class PanelIdleButtonHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.Button });
	}

	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		return panelId.decode(interaction.customId)?.action === 'playlist' ? this.some() : this.none();
	}

	public async run(interaction: ButtonInteraction<'cached'>) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await openPlaylistPanel(interaction);
	}
}
