import { container } from '@sapphire/framework';
import {
	MessageFlags,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { commandLabel } from '../../../../lib/commandMention.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { openerOnlyMessage } from '../../../../lib/ownerOnlyFilter.ts';
import { actorFromMember } from '../../application/actor.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { queueMovedText, queuePageOf } from '../views/queue.ts';
import { queueScreen } from './queueScreen.ts';
import { resolveQueueTrack } from './queueSelection.ts';

export type QueuePress = ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'>;
export type QueueInteraction = QueuePress | StringSelectMenuInteraction<'cached'> | ModalSubmitInteraction<'cached'>;

export async function replyNotQueueOwner(interaction: QueueInteraction): Promise<void> {
	await interaction.reply({
		flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
		components: [errorView(openerOnlyMessage(commandLabel('queue')))]
	});
}

/** `deferUpdate`를 마친 상호작용의 대기열 화면을 지금 대기열로 다시 그려요. */
export async function redrawQueue(
	interaction: QueueInteraction,
	player: CustomPlayer | undefined,
	options: { page?: number; feedback?: string } = {}
): Promise<void> {
	await interaction.editReply({
		components: [queueScreen(player, { ownerId: interaction.user.id, ...options })],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}

export async function moveQueuedTrack(interaction: QueueInteraction, player: CustomPlayer, token: string, position: number): Promise<void> {
	const { index, uid } = resolveQueueTrack(player, token);
	const { track, to } = await container.queueControl.move(actorFromMember(interaction.member), index, position - 1, {
		source: 'queue-view',
		uid
	});
	await redrawQueue(interaction, player, { page: queuePageOf(to - 1), feedback: queueMovedText(track, to) });
}
