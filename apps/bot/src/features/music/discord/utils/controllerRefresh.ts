import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { commandCode } from '../../../../lib/commandMention.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { thrownCode } from '../../../../lib/thrownError.ts';
import { buildControllerView } from '../../lavalink/player/controllerPayload.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';

export type ControllerInteraction = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;

/** 일반 패널의 버튼으로 연 나만 보이는 메뉴를 고른 뒤에 지워요. */
export async function closeEphemeralMenu(interaction: ControllerInteraction): Promise<void> {
	if (!interaction.message.flags.has(MessageFlags.Ephemeral)) return;
	await interaction.webhook.deleteMessage(interaction.message.id).catch(() => null);
}

/** 플레이어 메시지를 지금 상태로 다시 그려요. 인터랙션에는 응답하지 않아요. */
export async function redrawController(interaction: ControllerInteraction, player: CustomPlayer): Promise<void> {
	// 나만 보이는 메뉴나 알림에서 눌렀으면 그 메시지는 플레이어가 아니에요.
	if (interaction.message.flags.has(MessageFlags.Ephemeral)) {
		container.playerNotifier.updateController(player);
		return;
	}
	if (player.messageId === interaction.message.id) {
		await container.playerNotifier.redraw(player, interaction.message);
		return;
	}
	const components = await buildControllerView(container.lavalink, player, player.volume, interaction.message.channelId, undefined, true);
	await interaction.message.edit({
		components: [components],
		attachments: [],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { roles: [], users: [] }
	});
	container.playerNotifier.updateController(player);
}

/** 메시지나 인터랙션이 만료됐으면 false. */
async function refreshController(interaction: ControllerInteraction, player: CustomPlayer): Promise<boolean> {
	try {
		// 채널 설정 조회가 끝나기 전에 interaction을 ACK해 Discord의 3초 제한을 피한다.
		if (!interaction.deferred) await interaction.deferUpdate();
		await redrawController(interaction, player);
		return true;
	} catch (error) {
		const code = thrownCode(error);
		if (code === 10008 || code === 10062 || code === 40060) return false;
		throw error;
	}
}

/** 컨트롤러를 다시 그리고, 고칠 수 없으면 `/현재곡`으로 새로 불러오라고 알려요. */
export async function updateControllerOrFail(interaction: ControllerInteraction, player: CustomPlayer): Promise<void> {
	if (!(await refreshController(interaction, player))) {
		await interaction
			.followUp({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [
					errorView(`${emoji('clock')} 오래된 플레이어라 바꿀 수 없어요. ${commandCode('nowplaying', '으로/로')} 새로 불러와 주세요.`)
				]
			})
			.catch(() => null);
	}
}
