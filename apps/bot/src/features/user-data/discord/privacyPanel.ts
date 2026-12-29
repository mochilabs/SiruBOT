import { container } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction, type ContainerBuilder, type Message, type RepliableInteraction } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { createComponentSession } from '../../../lib/componentSession.ts';
import { confirmInFollowUp } from '../../../lib/confirmation.ts';
import { expiredScreen } from '../../../lib/expiredScreen.ts';
import { notice } from '../../../lib/notice.ts';
import { deleteAccountData, purgeUserData, summarizeUserData } from '../application/userDataService.ts';
import { openAiMemoryPanel } from './aiMemoryPanel.ts';
import { aiMemoryId, privacyId } from './customIds.ts';
import { erasedView, eraseConfirmation, privacyView, type EraseScope } from './views/privacy.ts';

const SESSION_MS = 5 * 60_000;

/** 만든 목소리나 예전 복제용 녹음을 지우지 못했으면 true */
async function voicesLeft(userId: string): Promise<boolean> {
	const { ttsService, voiceLab } = container;
	const left = async (erase: () => Promise<boolean>) => {
		try {
			return await erase();
		} catch (error) {
			container.logger.warn(`[privacy] voices not deleted (user ${userId}): ${error}`);
			return true;
		}
	};
	const results = await Promise.all([
		left(async () => Boolean(ttsService?.isEnabled()) && (await ttsService.deleteOwnedRecordings(userId)).failed > 0),
		left(async () => {
			await voiceLab?.eraseUser(userId);
			return false;
		})
	]);
	return results.includes(true);
}

export async function eraseUserData(scope: EraseScope, userId: string): Promise<ContainerBuilder> {
	await (scope === 'account' ? deleteAccountData(container.db, userId) : purgeUserData(container.db, userId));
	container.ttsUserSettings?.forgetUser(userId);
	await container.debugReports?.forgetUser(userId);
	return erasedView(scope, await voicesLeft(userId));
}

type PrivacyPayload = ReturnType<typeof privacyMessage>;

function privacyMessage(view: ContainerBuilder) {
	return { flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] }, components: [view] };
}

/** deferReply나 deferUpdate를 마친 상호작용의 답장에 내 정보 화면을 띄워요. */
export function showPrivacyPanel(interaction: RepliableInteraction): Promise<void> {
	return runPrivacyPanel(interaction.user.id, (payload) => interaction.editReply(payload));
}

/** 이미 응답한 상호작용에서, 보던 화면은 그대로 두고 나만 보는 새 메시지로 내 정보를 열어요. */
export function openPrivacyPanel(interaction: RepliableInteraction): Promise<void> {
	let opened: Message | null = null;
	return runPrivacyPanel(interaction.user.id, async (payload) => {
		opened = opened
			? await interaction.editReply({ ...payload, message: opened.id })
			: await interaction.followUp({ ...payload, flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] });
		return opened;
	});
}

async function runPrivacyPanel(userId: string, render: (payload: PrivacyPayload) => Promise<Message>): Promise<void> {
	const show = async () => render(privacyMessage(privacyView(await summarizeUserData(container.db, userId))));

	createComponentSession<ButtonInteraction<'cached'>>(await show(), {
		owner: {
			userId,
			accept: ({ customId }) => privacyId.decode(customId) !== null || aiMemoryId.decode(customId)?.action === 'open'
		},
		time: SESSION_MS,
		logger: container.logger,
		onCollect: async (button, session) => {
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
			if (!session.settled) await show();
		},
		onTimeout: async () => {
			await render(privacyMessage(expiredScreen('privacy'))).catch(() => undefined);
		}
	});
}
