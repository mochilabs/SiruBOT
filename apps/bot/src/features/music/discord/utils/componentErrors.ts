import { UserError, container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { errorView } from '../../../../lib/errorView.ts';

type ComponentInteraction = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'> | ModalSubmitInteraction<'cached'>;

/** 컬렉터 안의 오류는 전역 오류 처리로 가지 않아서, 누른 사람에게 여기서 직접 알려요. */
export async function replyComponentError(interaction: ComponentInteraction, error: unknown): Promise<void> {
	const known = error instanceof AppError || error instanceof UserError;
	if (!known) container.logger.error(`[music] component interaction failed (guild ${interaction.guildId}):`, error);
	const message = known ? error.message : `${emoji('error')} 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.`;
	const payload = { flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] as const, components: [errorView(message)] };
	if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => null);
	else await interaction.reply(payload).catch(() => null);
}
