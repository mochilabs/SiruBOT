import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { RepeatMode } from 'lavalink-client';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ContainerBuilder } from 'discord.js';
import { notice } from '../../../../lib/notice.ts';
import { actorFromMember } from '../../application/actor.ts';
import { controllerId } from '../customIds.ts';
import { relatedUpdated } from '../views/related.ts';
import { repeatUpdated } from '../views/repeat.ts';
import type { ControllerInteraction } from './controllerRefresh.ts';

/** 결과를 누른 사람에게만 알리면서, 답장을 기다리지 않고 플레이어도 함께 다시 그려요. */
export async function replyResult(
	interaction: ControllerInteraction,
	act: () => Promise<ContainerBuilder>,
	redraw: () => Promise<void>
): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const view = await act();
	await Promise.all([
		interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } }),
		redraw()
	]);
}

export async function shuffleQueue(interaction: ControllerInteraction, redraw: () => Promise<void>): Promise<void> {
	await replyResult(
		interaction,
		async () => {
			const { count } = await container.queueControl.shuffle(actorFromMember(interaction.member), { source: 'controller' });
			const undo = new ButtonBuilder()
				.setCustomId(controllerId.encode('undoShuffle'))
				.setLabel('셔플 되돌리기')
				.setStyle(ButtonStyle.Secondary);
			return notice(`${emoji('shuffle')} 대기열의 **${count}곡**을 셔플했어요.`).addActionRowComponents(
				new ActionRowBuilder<ButtonBuilder>().addComponents(undo)
			);
		},
		redraw
	);
}

export async function setRepeat(interaction: ControllerInteraction, mode: RepeatMode, redraw: () => Promise<void>): Promise<void> {
	await replyResult(
		interaction,
		async () => {
			const result = await container.music.setRepeat(actorFromMember(interaction.member), mode);
			return repeatUpdated({ mode: result.mode });
		},
		redraw
	);
}

export async function toggleAutoplay(interaction: ControllerInteraction, redraw: () => Promise<void>): Promise<void> {
	await replyResult(
		interaction,
		async () => {
			const { enabled } = await container.music.setAutoplay(actorFromMember(interaction.member));
			return relatedUpdated(enabled);
		},
		redraw
	);
}
