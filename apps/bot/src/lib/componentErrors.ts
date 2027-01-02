import { container } from '@sapphire/framework';
import { MessageFlags, type MessageComponentInteraction, type ModalSubmitInteraction } from 'discord.js';
import { presentError } from './errorPresenter.ts';
import { reportError } from './errorReport.ts';
import { errorView } from './errorView.ts';
import { UNEXPECTED_ERROR_DETAIL, unexpectedErrorView } from './unexpectedErrorView.ts';

/** 컬렉터 안의 오류는 전역 오류 처리로 가지 않아서, 누른 사람에게 여기서 직접 알려요. */
export async function replyComponentError(interaction: MessageComponentInteraction | ModalSubmitInteraction, error: unknown): Promise<void> {
	const { message, report } = presentError(error, UNEXPECTED_ERROR_DETAIL);
	const stamp = report ? reportError(error) : undefined;
	if (stamp) container.logger.error(`component interaction failed [${stamp.code}] (guild ${interaction.guildId}):`, error);
	const payload = {
		flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] as const,
		components: [stamp ? await unexpectedErrorView(message, stamp) : errorView(message)],
		allowedMentions: { parse: [] }
	};
	if (interaction.deferred && !interaction.replied) {
		await interaction
			.editReply({
				flags: [MessageFlags.IsComponentsV2],
				components: payload.components,
				allowedMentions: payload.allowedMentions
			})
			.catch(() => interaction.followUp(payload).catch(() => null));
	} else if (interaction.replied) {
		await interaction.followUp(payload).catch(() => null);
	} else {
		await interaction.reply(payload).catch(() => null);
	}
}
