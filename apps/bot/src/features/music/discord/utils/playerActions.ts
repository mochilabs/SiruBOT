import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js';
import { notice } from '../../../../lib/notice.ts';
import { actorFromMember } from '../../application/actor.ts';
import { controllerId } from '../customIds.ts';
import type { ControllerInteraction } from './controllerRefresh.ts';

/** 버튼과 더 보기 메뉴가 같이 써요. 플레이어 메시지를 다시 그리는 일은 부른 쪽이 해요. */
export async function shuffleQueue(interaction: ControllerInteraction): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const { count } = await container.queueControl.shuffle(actorFromMember(interaction.member), { source: 'controller' });
	const view = notice(`${emoji('shuffle')} 대기열의 **${count}곡**을 셔플했어요.`);
	view.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(controllerId.encode('undoShuffle')).setLabel('셔플 되돌리기').setStyle(ButtonStyle.Secondary)
		)
	);
	await interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
}

export async function toggleAutoplay(interaction: ControllerInteraction): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const { enabled } = await container.music.setAutoplay(actorFromMember(interaction.member));
	await interaction.editReply({
		components: [notice(`${emoji('sparkle')} 추천 곡 자동재생을 **${enabled ? '켰어요' : '껐어요'}**.`)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}
