import { randomUUID } from 'node:crypto';
import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { parseKstDateTime, SCHEDULED_MESSAGE_REPEATS, type ScheduledMessageRepeat } from '@sirubot/utils/scheduledMessage';
import {
	MessageFlags,
	type InteractionEditReplyOptions,
	type Message,
	type MessageComponentInteraction,
	type ModalSubmitInteraction
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { createComponentSession } from '../../../lib/componentSession.ts';
import { confirmInFollowUp } from '../../../lib/confirmation.ts';
import { expiredScreen } from '../../../lib/expiredScreen.ts';
import { canManageGuild, missingPermissionMessage } from '../../../lib/manageGuild.ts';
import { notice } from '../../../lib/notice.ts';
import type { ScheduledMessageEntry } from '../application/scheduledMessageService.ts';
import { announceDraftId } from './customIds.ts';
import {
	ANNOUNCE_FIELDS,
	announcementModal,
	announcementProblemView,
	mentionConfirmation,
	scheduledMessageCreatedView,
	scheduledMessageDetailView,
	scheduledMessageListView,
	type AnnouncementDraft
} from './views/scheduledMessageViews.ts';

const FORM_MS = 14 * 60_000;
const DRAFT_MS = 10 * 60_000;
const MENTION_PATTERN = /<@(?:&|!?)?\d{17,20}>/g;
export const WHEN_FORMAT_MESSAGE = '시각은 "2026-12-25 09:00"처럼 입력해 주세요. (한국 시간)';

export interface AnnounceSurface {
	guildId: string;
	editReply(options: InteractionEditReplyOptions): Promise<Message>;
}

export const emptyAnnouncement = (channelId: string | null = null): AnnouncementDraft => ({ channelId, when: '', content: '', repeat: 'none' });

export const mentionsIn = (content: string): string[] => [...new Set(content.match(MENTION_PATTERN) ?? [])];

/** defer를 마친 상호작용의 답장에 예약 목록을 띄워요. */
export async function showAnnounceList(surface: AnnounceSurface, feedback?: string): Promise<void> {
	await surface.editReply(scheduledMessageListView(await container.scheduledMessages.list(surface.guildId), feedback));
}

export async function findAnnouncement(guildId: string, seriesId: string): Promise<ScheduledMessageEntry | null> {
	return (await container.scheduledMessages.list(guildId)).find((entry) => entry.seriesId === seriesId) ?? null;
}

export async function showAnnounceDetail(surface: AnnounceSurface, seriesId: string): Promise<void> {
	const entry = await findAnnouncement(surface.guildId, seriesId);
	if (!entry) return showAnnounceList(surface, `${emoji('info')} 이미 보냈거나 지워진 예약이에요.`);
	await surface.editReply(scheduledMessageDetailView(entry));
}

function readDraft(submitted: ModalSubmitInteraction<'cached'>): AnnouncementDraft {
	const { fields } = submitted;
	const repeat = fields.getRadioGroup(ANNOUNCE_FIELDS.repeat);
	return {
		channelId: fields.getSelectedChannels(ANNOUNCE_FIELDS.channel)?.first()?.id ?? null,
		when: fields.getTextInputValue(ANNOUNCE_FIELDS.when),
		content: fields.getTextInputValue(ANNOUNCE_FIELDS.content),
		repeat: SCHEDULED_MESSAGE_REPEATS.find((value): value is ScheduledMessageRepeat => value === repeat) ?? 'none'
	};
}

/** 새 공지 입력창을 열고 예약까지 이어가요. 틀리면 쓴 내용을 그대로 채워 다시 열 수 있어요. */
export async function createAnnouncement(from: MessageComponentInteraction<'cached'>, draft: AnnouncementDraft): Promise<void> {
	const formId = announceDraftId.encode('form', { formId: randomUUID() });
	await from.showModal(announcementModal(formId, draft));
	const submitted = await from
		.awaitModalSubmit({ time: FORM_MS, filter: (s) => s.user.id === from.user.id && s.customId === formId })
		.catch(() => null);
	if (!submitted) return;
	if (!canManageGuild(submitted)) {
		await submitted.reply({
			components: [notice(missingPermissionMessage())],
			flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
		});
		return;
	}
	await submitted.deferUpdate();
	await schedule(submitted, readDraft(submitted));
}

async function schedule(submitted: ModalSubmitInteraction<'cached'>, draft: AnnouncementDraft): Promise<void> {
	const runAt = parseKstDateTime(draft.when);
	if (!runAt) return showProblem(submitted, draft, WHEN_FORMAT_MESSAGE);
	if (!draft.channelId) return showProblem(submitted, draft, '보낼 채널을 골라 주세요.');

	const mentions = mentionsIn(draft.content);
	const answer = mentions.length > 0 ? await confirmInFollowUp(submitted, mentionConfirmation(mentions, runAt)) : null;
	if (answer && !answer.confirmed) return showAnnounceList(submitted);
	try {
		const entry = await container.scheduledMessages.create({
			guildId: submitted.guildId,
			userId: submitted.user.id,
			channelId: draft.channelId,
			content: draft.content,
			runAt,
			repeat: draft.repeat
		});
		if (answer?.confirmed) await answer.finish(notice(`${emoji('success')} 예약했어요.`));
		await submitted.editReply(scheduledMessageCreatedView(entry));
	} catch (error) {
		if (!(error instanceof AppError)) throw error;
		if (answer?.confirmed) await answer.finish(notice(`${emoji('error')} 예약하지 못했어요.`));
		await showProblem(submitted, draft, error.userMessage);
	}
}

async function showProblem(submitted: ModalSubmitInteraction<'cached'>, draft: AnnouncementDraft, problem: string): Promise<void> {
	const formId = randomUUID();
	const message = await submitted.editReply(announcementProblemView(problem, formId));
	createComponentSession<MessageComponentInteraction<'cached'>>(message, {
		owner: { userId: submitted.user.id, accept: (component) => announceDraftId.decode(component.customId)?.formId === formId },
		time: DRAFT_MS,
		logger: container.logger,
		// 입력창을 닫았다가 다시 누를 수 있어서 세션을 끝내지 않아요.
		onCollect: async (component) => {
			if (!canManageGuild(component)) {
				await component.reply({
					components: [notice(missingPermissionMessage())],
					flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
				});
				return;
			}
			await createAnnouncement(component, draft);
		},
		onTimeout: async () => {
			// 그사이 예약을 마쳤거나 목록으로 갔으면 그 화면을 그대로 둬요.
			const shown = await submitted.fetchReply().catch(() => null);
			if (!shown || !JSON.stringify(shown.components).includes(formId)) return;
			await submitted.editReply({ components: [expiredScreen('announce')] }).catch(() => undefined);
		}
	});
}
