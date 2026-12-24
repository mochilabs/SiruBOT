import { container } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type ContainerBuilder } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { createComponentSession } from '../../../lib/componentSession.ts';
import { confirmInFollowUp } from '../../../lib/confirmation.ts';
import { notice } from '../../../lib/notice.ts';
import { deleteAccountData, purgeUserData, summarizeUserData } from '../application/userDataService.ts';
import { openAiMemoryPanel } from './aiMemoryPanel.ts';
import { aiMemoryId, privacyId } from './customIds.ts';
import { erasedView, eraseConfirmation, privacyView, type EraseScope } from './views/privacy.ts';

const SESSION_MS = 5 * 60_000;

/** 지우지 못한 복제 음성이 남아 있으면 true */
async function cloneVoicesLeft(userId: string): Promise<boolean> {
	const tts = container.ttsService;
	if (!tts?.isEnabled()) return false;
	try {
		return (await tts.deleteOwnedClones(userId)).failed > 0;
	} catch (error) {
		container.logger.warn(`[privacy] clone voices not deleted (user ${userId}): ${error}`);
		return true;
	}
}

export async function eraseUserData(scope: EraseScope, userId: string): Promise<ContainerBuilder> {
	await (scope === 'account' ? deleteAccountData(container.db, userId) : purgeUserData(container.db, userId));
	container.ttsUserSettings?.forgetUser(userId);
	return erasedView(scope, await cloneVoicesLeft(userId));
}

/** deferReply를 마친 명령의 답장에 내 정보 화면을 띄워요. */
export async function showPrivacyPanel(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const userId = interaction.user.id;
	const show = async () =>
		interaction.editReply({
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] },
			components: [privacyView(await summarizeUserData(container.db, userId))]
		});

	createComponentSession<ButtonInteraction<'cached'>>(await show(), {
		owner: {
			userId,
			accept: ({ customId }) => privacyId.decode(customId) !== null || aiMemoryId.decode(customId)?.action === 'open'
		},
		time: SESSION_MS,
		logger: container.logger,
		onCollect: async (button) => {
			const scope = privacyId.decode(button.customId)?.action;
			if (!scope) {
				await openAiMemoryPanel(button, { memory: container.aiMemoryService, logger: container.logger });
				return;
			}
			await button.deferUpdate();
			const answer = await confirmInFollowUp(button, eraseConfirmation(scope, await summarizeUserData(container.db, userId)));
			if (!answer.confirmed) return;
			try {
				await answer.finish(await eraseUserData(scope, userId));
			} catch (error) {
				container.logger.error(`[privacy] ${scope} erase failed (user ${userId}): ${error}`);
				await answer.finish(notice(`${emoji('error')} 데이터를 지우지 못했어요. 잠시 후 다시 시도해 주세요.`));
			}
			await show();
		}
	});
}
