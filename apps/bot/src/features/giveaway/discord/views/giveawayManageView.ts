import { emoji } from '@sirubot/utils';
import { describeGiveawayCondition, GIVEAWAY_WINNERS_MAX } from '@sirubot/utils/giveaway';
import { formatKstDateTime } from '@sirubot/utils/scheduledMessage';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ContainerBuilder,
	type OverflowMenuBuilder
} from 'discord.js';
import { overflowMenu } from '../../../../lib/overflowMenu.ts';
import type { ConfirmOptions } from '../../../../lib/confirmation.ts';
import { clipChoiceName } from '../../../../lib/autocomplete.ts';
import { notice } from '../../../../lib/notice.ts';
import type { GiveawayDetail, GiveawaySummary } from '../../application/giveawayService.ts';
import { giveawayManageId } from '../customIds.ts';

export const REROLL_COUNT_FIELD = 'count';

const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const lines = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join('\n');
const button = (customId: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const row = (...buttons: Array<ButtonBuilder | OverflowMenuBuilder>) =>
	new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(buttons);
const message = (view: ContainerBuilder) => ({
	flags: MessageFlags.IsComponentsV2 as const,
	components: [view],
	allowedMentions: { parse: [] as never[] }
});

export function giveawayListView(running: GiveawaySummary[], ended: GiveawaySummary[], feedback?: string) {
	const rows = [...running, ...ended];
	const view = notice(
		lines(
			feedback,
			`### ${emoji('party')} 나눔 관리`,
			rows.length > 0 ? `진행 중 ${running.length}개, 최근 끝난 나눔 ${ended.length}개` : '진행 중인 나눔이 없어요. 새 나눔으로 열어 보세요.',
			rows.length > 0 ? '-# 나눔을 고르면 마감, 취소, 다시 뽑기를 할 수 있어요.' : null
		)
	);
	if (rows.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(giveawayManageId.encode('select'))
					.setPlaceholder('나눔을 골라요')
					.addOptions(
						rows.map((item) => ({
							label: clipChoiceName(item.prize),
							description: item.status === 'running' ? `진행 중, ${formatKstDateTime(item.endsAt)} 마감` : '끝난 나눔',
							value: item.id
						}))
					)
			)
		);
	}
	return message(
		view.addActionRowComponents(row(button(giveawayManageId.encode('create'), '새 나눔', ButtonStyle.Primary).setEmoji(emoji('party'))))
	);
}

export function giveawayDetailView(giveaway: GiveawayDetail, feedback?: string) {
	const running = giveaway.status === 'running';
	const { id } = giveaway;
	const time = unix(giveaway.endedAt ?? giveaway.endsAt);
	const winners = giveaway.winnerIds.map((winner) => `<@${winner}>`).join(' ');
	const view = notice(
		lines(
			feedback,
			`### ${emoji('party')} ${giveaway.prize}`,
			running
				? `${emoji('status_on')} 진행 중, <#${giveaway.channelId}>`
				: `${emoji('status_off')} <t:${time}:R> 끝남, <#${giveaway.channelId}>`,
			`${emoji('trophy')} ${running ? `당첨자 ${giveaway.winnerCount}명` : winners ? `당첨자 ${winners}` : '당첨자가 없어요'}`,
			`${emoji('people')} 참여자 ${giveaway.entryCount}명`,
			running ? `${emoji('hourglass')} <t:${time}:f> 마감` : null,
			...giveaway.conditions.map((condition) => `- ${describeGiveawayCondition(condition)}`)
		)
	);
	const back = button(giveawayManageId.encode('list'), '목록으로', ButtonStyle.Secondary);
	return message(
		view.addActionRowComponents(
			running
				? row(
						button(giveawayManageId.encode('end', { id }), '지금 마감', ButtonStyle.Primary),
						back,
						overflowMenu({
							items: [
								{
									label: '나눔 취소',
									icon: emoji('trash'),
									danger: true,
									to: { customId: giveawayManageId.encode('cancel', { id }) }
								}
							]
						})
					)
				: row(button(giveawayManageId.encode('reroll', { id }), '당첨자 다시 뽑기', ButtonStyle.Primary), back)
		)
	);
}

export function giveawayCloseConfirmation(giveaway: GiveawayDetail, action: 'end' | 'cancel'): ConfirmOptions {
	if (action === 'cancel') {
		return {
			title: `"${giveaway.prize}" 나눔을 취소할까요?`,
			body: '추첨 없이 나눔을 취소해요. 되돌릴 수 없어요.',
			confirmLabel: '취소하기',
			cancelLabel: '그대로 두기',
			confirmStyle: 'danger'
		};
	}
	return {
		title: `"${giveaway.prize}" 나눔을 지금 마감할까요?`,
		body: `바로 마감하고 참여자 ${giveaway.entryCount}명 중 ${giveaway.winnerCount}명을 뽑아 발표해요. 되돌릴 수 없어요.`,
		confirmLabel: '마감하기',
		cancelLabel: '그대로 두기',
		confirmStyle: 'primary'
	};
}

export function giveawayRerollModal(formId: string, prize: string): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('당첨자 다시 뽑기')
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(`**${prize}** 당첨자를 새로 뽑아 채널에 발표해요. 이미 뽑힌 사람은 빼요. 발표는 되돌릴 수 없어요.`)
		)
		.addLabelComponents(
			new LabelBuilder()
				.setLabel(`몇 명을 다시 뽑을까요? (1~${GIVEAWAY_WINNERS_MAX})`)
				.setTextInputComponent(
					new TextInputBuilder().setCustomId(REROLL_COUNT_FIELD).setStyle(TextInputStyle.Short).setValue('1').setMaxLength(2)
				)
		);
}
