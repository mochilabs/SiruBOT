import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { StringSelectMenuInteraction } from 'discord.js';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { controllerId, type PlayerScreen } from '../customIds.ts';
import { redrawController } from '../utils/controllerRefresh.ts';
import { openPlayerScreen } from '../utils/playerScreens.ts';
import { isPlayerScreen } from '../views/playerMenu.ts';

/** 고정 패널의 더 보기 메뉴예요. */
export default class PlayerMenuHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.SelectMenu });
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild() || controllerId.decode(interaction.customId)?.action !== 'more') return this.none();
		const screen = interaction.values[0];
		return isPlayerScreen(screen) ? this.some(screen) : this.none();
	}

	public async run(interaction: StringSelectMenuInteraction<'cached'>, screen: PlayerScreen) {
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		try {
			await openPlayerScreen(interaction, screen, player);
		} finally {
			// 다시 그려야 고른 항목이 지워져 같은 항목을 또 고를 수 있어요.
			if (player?.queue.current) await redrawController(interaction, player).catch(() => null);
		}
	}
}
