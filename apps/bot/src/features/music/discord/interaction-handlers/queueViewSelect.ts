import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type StringSelectMenuInteraction } from 'discord.js';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { GUARD_MESSAGES, guardPlayerAccess } from '../utils/interactionGuards.ts';
import { moveQueuedTrack, replyNotQueueOwner } from '../utils/queueActions.ts';
import { queueScreen } from '../utils/queueScreen.ts';
import { resolveQueueSelection } from '../utils/queueSelection.ts';
import { decodeQueueSelectId, type QueueSelectView } from '../utils/queueViewId.ts';
import { MOVE_TO, queueMoveModal, queueTrackView } from '../views/queue.ts';

type ParsedSelect = { view: QueueSelectView; value: string };

export default class QueueViewSelectHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.SelectMenu });
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const view = decodeQueueSelectId(interaction.customId);
		const value = interaction.values[0];
		return view && value ? this.some<ParsedSelect>({ view, value }) : this.none();
	}

	public async run(interaction: StringSelectMenuInteraction<'cached'>, { view, value }: ParsedSelect) {
		if (view.ownerId !== interaction.user.id) return replyNotQueueOwner(interaction);
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		if (view.action === 'mv') return this.move(interaction, player, view, value);

		const components = player
			? [queueTrackView({ player, index: resolveQueueSelection(player, value), ownerId: view.ownerId })]
			: [queueScreen(undefined, { ownerId: view.ownerId })];
		await interaction.update({ components, flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	}

	private async move(
		interaction: StringSelectMenuInteraction<'cached'>,
		player: CustomPlayer | undefined,
		view: Extract<QueueSelectView, { action: 'mv' }>,
		value: string
	) {
		const guarded = await guardPlayerAccess(interaction, player, GUARD_MESSAGES.djOnlyControl);
		if (!guarded) return;
		const total = getUserQueuedTracks(guarded).length;
		if (value === MOVE_TO.custom) {
			await interaction.showModal(queueMoveModal(view, total));
			return;
		}
		const position = value === MOVE_TO.first ? 1 : value === MOVE_TO.last ? total : Number(value);
		await interaction.deferUpdate();
		await moveQueuedTrack(interaction, guarded, view.token, position);
	}
}
