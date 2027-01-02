import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { Interaction, MenuActionItemInteraction } from 'discord.js';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { controllerId } from '../customIds.ts';
import { GUARD_MESSAGES, replyGuardError } from '../utils/interactionGuards.ts';
import { openVoiceServerScreen } from '../utils/voiceServerScreen.ts';

/** 고정 패널 하단 더보기 메뉴의 서버·대시보드 항목을 처리해요. */
export default class ControllerMenuHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.MessageComponent });
	}

	public override parse(interaction: Interaction) {
		if (!interaction.inCachedGuild() || !interaction.isMenuActionItem()) return this.none();
		const decoded = controllerId.decode(interaction.customId);
		return decoded?.action === 'voiceServer' ? this.some(decoded) : this.none();
	}

	public async run(interaction: MenuActionItemInteraction<'cached'>) {
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		if (!player) {
			await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
			return;
		}
		await openVoiceServerScreen(interaction, player, this.container);
	}
}
