import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type StringSelectMenuInteraction } from 'discord.js';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { controllerId } from '../customIds.ts';
import { redrawController } from '../utils/controllerRefresh.ts';
import { guardPlayerAccess } from '../utils/interactionGuards.ts';
import { resolveQueueSelection } from '../utils/queueSelection.ts';
import { queueTrackView } from '../views/queue.ts';

/** 고정 패널의 대기열 메뉴예요. 고른 곡을 바꾸는 화면을 고른 사람에게만 열어요. */
export default class QueuePickMenuHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.SelectMenu });
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild() || controllerId.decode(interaction.customId)?.action !== 'queuePick') return this.none();
		return this.some(interaction.values[0] ?? '');
	}

	public async run(interaction: StringSelectMenuInteraction<'cached'>, value: string) {
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		try {
			const guarded = await guardPlayerAccess(interaction, player);
			if (!guarded) return;
			await interaction.reply({
				components: [queueTrackView({ player: guarded, index: resolveQueueSelection(guarded, value), ownerId: interaction.user.id })],
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				allowedMentions: { parse: [] }
			});
		} finally {
			// 다시 그려야 고른 항목이 지워져 같은 곡을 또 고를 수 있어요.
			if (player?.queue.current) await redrawController(interaction, player).catch(() => null);
		}
	}
}
