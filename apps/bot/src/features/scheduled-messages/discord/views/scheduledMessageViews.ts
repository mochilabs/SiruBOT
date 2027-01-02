import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	RadioGroupBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ContainerBuilder,
	type OverflowMenuBuilder
} from 'discord.js';
import { emoji } from '@sirubot/utils';
import {
	describeRecurrence,
	formatKstDateTime,
	SCHEDULED_MESSAGE_CONTENT_MAX,
	SCHEDULED_MESSAGE_REPEAT_LABELS,
	SCHEDULED_MESSAGE_REPEATS,
	type ScheduledMessageRepeat
} from '@sirubot/utils/scheduledMessage';
import { overflowMenu } from '../../../../lib/overflowMenu.ts';
import type { ConfirmOptions } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import type { ScheduledMessageEntry } from '../../application/scheduledMessageService.ts';
import { announceDraftId, announceListId } from '../customIds.ts';

const SELECT_MAX = 25;
const LIST_TEXT_MAX = 3_400;
const QUOTE_MAX = 1_500;
const MENTIONS_SHOWN = 10;

export const ANNOUNCE_FIELDS = { channel: 'channel', when: 'when', content: 'content', repeat: 'repeat' } as const;

export interface AnnouncementDraft {
	channelId: string | null;
	when: string;
	content: string;
	repeat: ScheduledMessageRepeat;
}

const button = (customId: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const row = (...buttons: Array<ButtonBuilder | OverflowMenuBuilder>) =>
	new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(buttons);
const backButton = () => button(announceListId.encode('list'), '목록으로', ButtonStyle.Secondary);
const message = (view: ContainerBuilder) => ({
	flags: MessageFlags.IsComponentsV2 as const,
	components: [view],
	allowedMentions: { parse: [] as never[] }
});

export function scheduledMessageNoticeView(text: string) {
	return message(notice(text));
}

export function contentSnippet(content: string, max: number): string {
	const flat = content.replace(/\s+/g, ' ').trim();
	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const quote = (content: string) =>
	contentClip(content)
		.split('\n')
		.map((line) => `> ${line}`)
		.join('\n');
const contentClip = (content: string) => (content.length > QUOTE_MAX ? `${content.slice(0, QUOTE_MAX - 1)}…` : content);

/** 반복이면 반복 규칙을, 아니면 보낼 시각을 보여줘요. */
export function scheduleTime(entry: ScheduledMessageEntry): string {
	const time = formatKstDateTime(entry.runAt);
	if (entry.status === 'failed') return `${time} 실패`;
	return entry.recurrence ? describeRecurrence(entry.recurrence) : time;
}

export function scheduledMessageLine(entry: ScheduledMessageEntry): string {
	const error = entry.status === 'failed' && entry.lastError ? `\n  -# 이유: ${contentSnippet(entry.lastError, 120)}` : '';
	return `- ${scheduleTime(entry)}, <#${entry.channelId}>, ${contentSnippet(entry.content, 60)}${error}`;
}

export function scheduledMessageListView(entries: readonly ScheduledMessageEntry[], feedback?: string) {
	const lines = [...(feedback ? [feedback] : []), `### ${emoji('clock')} 예약 공지 (${entries.length})`];
	let length = lines.join('\n').length;
	let shown = 0;
	for (const entry of entries) {
		const line = scheduledMessageLine(entry);
		if (length + line.length + 1 > LIST_TEXT_MAX) break;
		lines.push(line);
		length += line.length + 1;
		shown++;
	}
	if (entries.length === 0) lines.push('예약된 메시지가 없어요. 새 공지로 예약해 보세요.');
	else if (shown < entries.length || entries.length > SELECT_MAX) lines.push(`-# 전체 ${entries.length}개는 대시보드에서 볼 수 있어요.`);

	const view = notice(lines.join('\n'));
	if (entries.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(announceListId.encode('select'))
					.setPlaceholder('예약을 골라요')
					.addOptions(
						entries
							.slice(0, SELECT_MAX)
							.map((entry) => ({ label: contentSnippet(entry.content, 100), description: scheduleTime(entry), value: entry.seriesId }))
					)
			)
		);
	}
	return message(view.addActionRowComponents(row(button(announceListId.encode('create'), '새 공지', ButtonStyle.Primary))));
}

export function scheduledMessageDetailView(entry: ScheduledMessageEntry) {
	return message(
		notice(
			[
				`### ${emoji('clock')} ${formatKstDateTime(entry.runAt)}${entry.status === 'failed' ? ' 실패' : ''}`,
				`<#${entry.channelId}>, ${describeRecurrence(entry.recurrence)}`,
				...(entry.status === 'failed' && entry.lastError ? [`-# 이유: ${contentSnippet(entry.lastError, 200)}`] : []),
				quote(entry.content)
			].join('\n')
		).addActionRowComponents(
			row(
				backButton(),
				overflowMenu({
					items: [
						{
							label: '지우기',
							icon: emoji('trash'),
							danger: true,
							to: { customId: announceListId.encode('delete', { id: entry.seriesId }) }
						}
					]
				})
			)
		)
	);
}

export function scheduledMessageCreatedView(entry: ScheduledMessageEntry) {
	const time = formatKstDateTime(entry.runAt);
	const text = entry.recurrence
		? `**${describeRecurrence(entry.recurrence)}**마다 <#${entry.channelId}>에 보낼게요. 첫 공지는 ${time}이에요.`
		: `**${time}**에 <#${entry.channelId}>에 한 번 보낼게요.`;
	return message(notice(`${emoji('success')} ${text}\n${quote(entry.content)}`).addActionRowComponents(row(backButton())));
}

export function announcementProblemView(problem: string, formId: string) {
	return message(
		notice(`${emoji('error')} ${problem}\n쓴 내용은 그대로 남아 있어요.`).addActionRowComponents(
			row(button(announceDraftId.encode('again', { formId }), '다시 쓰기', ButtonStyle.Primary), backButton())
		)
	);
}

export function deleteConfirmation(entry: ScheduledMessageEntry): ConfirmOptions {
	return {
		title: '예약 공지를 지울까요?',
		body: `${formatKstDateTime(entry.runAt)}, ${contentSnippet(entry.content, 80)}\n${entry.recurrence ? '앞으로 보낼 모든 회차가 함께 지워져요. ' : ''}되돌릴 수 없어요.`,
		confirmLabel: '지우기'
	};
}

export function mentionConfirmation(mentions: readonly string[], runAt: Date): ConfirmOptions {
	const rest = mentions.length > MENTIONS_SHOWN ? ` 외 ${mentions.length - MENTIONS_SHOWN}개` : '';
	return {
		title: '멘션이 포함된 공지를 예약할까요?',
		body: `${formatKstDateTime(runAt)}에 ${mentions.slice(0, MENTIONS_SHOWN).join(', ')}${rest}에게 알림이 갈 수 있어요.`,
		confirmLabel: '예약하기',
		confirmStyle: 'primary'
	};
}

export function announcementModal(formId: string, draft: AnnouncementDraft): ModalBuilder {
	const channel = new ChannelSelectMenuBuilder()
		.setCustomId(ANNOUNCE_FIELDS.channel)
		.setPlaceholder('채널을 골라요')
		.setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
		.setRequired(true);
	if (draft.channelId) channel.setDefaultChannels(draft.channelId);
	const when = new TextInputBuilder()
		.setCustomId(ANNOUNCE_FIELDS.when)
		.setStyle(TextInputStyle.Short)
		.setPlaceholder('2026-12-25 09:00')
		.setMaxLength(16);
	if (draft.when) when.setValue(draft.when);
	const content = new TextInputBuilder()
		.setCustomId(ANNOUNCE_FIELDS.content)
		.setStyle(TextInputStyle.Paragraph)
		.setPlaceholder('줄을 바꿔 써도 돼요')
		.setMaxLength(SCHEDULED_MESSAGE_CONTENT_MAX);
	if (draft.content) content.setValue(draft.content);
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('새 공지')
		.addLabelComponents(
			new LabelBuilder().setLabel('보낼 채널').setChannelSelectMenuComponent(channel),
			new LabelBuilder().setLabel('보낼 시각 (한국 시간)').setTextInputComponent(when),
			new LabelBuilder().setLabel('내용').setDescription('@everyone과 @here는 쓸 수 없어요.').setTextInputComponent(content),
			new LabelBuilder()
				.setLabel('반복')
				.setDescription('매주, 매월 반복은 쓴 시각의 요일과 날짜를 따라요.')
				.setRadioGroupComponent(
					new RadioGroupBuilder().setCustomId(ANNOUNCE_FIELDS.repeat).addOptions(
						SCHEDULED_MESSAGE_REPEATS.map((value) => ({
							value,
							label: SCHEDULED_MESSAGE_REPEAT_LABELS[value],
							default: value === draft.repeat
						}))
					)
				)
		);
}
