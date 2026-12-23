import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
	type ButtonInteraction,
	type GuildMember,
	type RepliableInteraction
} from 'discord.js';
import { replyComponentError } from './componentErrors.ts';
import { createComponentSession } from './componentSession.ts';
import { retryId } from './screenIds.ts';
import { notice } from './notice.ts';

const RETRY_WINDOW_MS = 5 * 60_000;

/** 사용자가 스스로 풀 수 있는 막힘이에요. 풀고 나서 누를 버튼 이름을 함께 정해요. */
export interface Blocker {
	message: string;
	retryLabel: string;
}

function blockerView({ message, retryLabel }: Blocker) {
	return notice(message).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(retryId.encode('retry')).setLabel(retryLabel).setEmoji(emoji('repeat')).setStyle(ButtonStyle.Primary)
		)
	);
}

/** 막혔으면 이유와 다시 하기 버튼을 보여주고 false를 돌려줘요. 풀리면 명령을 다시 치지 않아도 `retry`로 이어져요. */
export async function ensureUnblocked(
	interaction: RepliableInteraction<'cached'>,
	findBlocker: (member: GuildMember) => Promise<Blocker | null>,
	retry: (button: ButtonInteraction<'cached'>) => Promise<void>
): Promise<boolean> {
	const blocker = await findBlocker(interaction.member);
	if (!blocker) return true;

	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const message = await interaction.editReply({ components: [blockerView(blocker)], flags: [MessageFlags.IsComponentsV2] });
	createComponentSession<ButtonInteraction<'cached'>>(message, {
		owner: { userId: interaction.user.id, accept: (component) => retryId.decode(component.customId) !== null },
		time: RETRY_WINDOW_MS,
		logger: container.logger,
		onCollect: async (button, session) => {
			const stillBlocked = await findBlocker(button.member);
			if (stillBlocked) {
				await button.update({ components: [blockerView(stillBlocked)], flags: [MessageFlags.IsComponentsV2] });
				return;
			}
			if (!session.settle()) return;
			try {
				await retry(button);
			} catch (error) {
				await replyComponentError(button, error);
			}
			await interaction.deleteReply().catch(() => null);
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [notice(blocker.message)], flags: [MessageFlags.IsComponentsV2] }).catch(() => null);
		}
	});
	return false;
}
