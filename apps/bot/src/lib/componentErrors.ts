import { container } from '@sapphire/framework';
import {
	MessageFlags,
	type ContainerBuilder,
	type InteractionReplyOptions,
	type MessageComponentInteraction,
	type ModalSubmitInteraction,
	type RepliableInteraction
} from 'discord.js';
import { presentError } from './errorPresenter.ts';
import { reportError } from './errorReport.ts';
import { errorView } from './errorView.ts';
import { UNEXPECTED_ERROR_DETAIL, unexpectedErrorView } from './unexpectedErrorView.ts';

const NO_MENTIONS = { parse: [] as [] };

/**
 * 오류 화면을 상호작용 상태에 맞는 자리에 보내요.
 * `deferUpdate` 뒤의 `@original`은 버튼이 달린 메시지(고정 패널 등)라서 절대 수정하지 않아요. 이때는 `interaction.ephemeral`이 null이에요.
 */
export async function sendInteractionError(
	interaction: RepliableInteraction | MessageComponentInteraction | ModalSubmitInteraction,
	view: ContainerBuilder,
	ephemeral: boolean
): Promise<void> {
	const payload: InteractionReplyOptions = {
		flags: ephemeral ? [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] : [MessageFlags.IsComponentsV2],
		components: [view],
		allowedMentions: NO_MENTIONS
	};

	if (!interaction.deferred && !interaction.replied) {
		await interaction.reply(payload);
		return;
	}

	const waitingForReply = interaction.deferred && !interaction.replied && typeof interaction.ephemeral === 'boolean';
	if (waitingForReply) {
		if (interaction.ephemeral || !ephemeral) {
			await interaction.editReply({ flags: [MessageFlags.IsComponentsV2], components: [view], allowedMentions: NO_MENTIONS });
			return;
		}
		// 공개 대기 답장이 남아 있으면 첫 followUp이 그 자리를 채워 공개로 보여요.
		await interaction.deleteReply().catch(() => null);
	}
	await interaction.followUp(payload);
}

/** 컬렉터 안의 오류는 전역 오류 처리로 가지 않아서, 누른 사람에게 여기서 직접 알려요. */
export async function replyComponentError(interaction: MessageComponentInteraction | ModalSubmitInteraction, error: unknown): Promise<void> {
	const { message, report } = presentError(error, UNEXPECTED_ERROR_DETAIL);
	const stamp = report ? reportError(error) : undefined;
	if (stamp) container.logger.error(`component interaction failed [${stamp.code}] (guild ${interaction.guildId}):`, error);
	const view = stamp ? await unexpectedErrorView(message, stamp) : errorView(message);
	await sendInteractionError(interaction, view, true).catch(() => null);
}
