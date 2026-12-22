import { container } from '@sapphire/framework';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type SlashCommandSubcommandBuilder,
	type StringSelectMenuInteraction
} from 'discord.js';
import { formatKstDateTime } from '@sirubot/utils/scheduledMessage';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import type { ScheduledMessageEntry } from '../../application/scheduledMessageService.ts';
import { emoji } from '@sirubot/utils';
import { announceListId } from '../customIds.ts';
import { contentSnippet, scheduledMessageListView, scheduledMessageNoticeView } from '../views/scheduledMessageViews.ts';

export const name = 'list';
export const ko = '목록';
export const description = '이 서버의 예약 메시지를 보여줘요.';
export const descriptionEn = 'List the scheduled messages of this server.';
export const preconditions: string[] = ['ManageGuild'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

const SELECT_ID = announceListId.encode('select');
const DELETE_ID = announceListId.encode('delete');
const SELECT_MAX = 25;
const V2 = [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[];

function listPanel(entries: readonly ScheduledMessageEntry[], selected: string | null, banner?: string) {
	const view = scheduledMessageListView(entries).components[0]!;
	if (banner) view.spliceComponents(0, 0, new TextDisplayBuilder().setContent(banner));
	view.addActionRowComponents(
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(SELECT_ID)
				.setPlaceholder('지울 예약을 골라요')
				.addOptions(
					entries.slice(0, SELECT_MAX).map((entry) => ({
						label: contentSnippet(`${formatKstDateTime(entry.runAt)} ${entry.content}`, 100),
						value: entry.seriesId,
						default: entry.seriesId === selected
					}))
				)
		)
	);
	view.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(DELETE_ID).setLabel('선택한 예약 지우기').setStyle(ButtonStyle.Danger).setDisabled(!selected)
		)
	);
	return view;
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const guildId = interaction.guildId;
	let entries = await container.scheduledMessages.list(guildId);
	if (entries.length === 0) {
		await interaction.editReply(scheduledMessageNoticeView(`${emoji('info')} 예약된 메시지가 없어요. /공지 만들기로 예약할 수 있어요.`));
		return;
	}
	let selected: string | null = null;
	const message = await interaction.editReply({ components: [listPanel(entries, selected)], flags: V2, allowedMentions: { parse: [] } });

	createComponentSession<ButtonInteraction | StringSelectMenuInteraction>(message, {
		owner: { userId: interaction.user.id },
		time: 10 * 60_000,
		idle: 3 * 60_000,
		onCollect: async (component) => {
			if (component.componentType === ComponentType.StringSelect) {
				selected = component.values[0] ?? null;
				await component.update({ components: [listPanel(entries, selected)], flags: V2 });
				return;
			}
			if (!selected) return;
			const seriesId = selected;
			const entry = entries.find((item) => item.seriesId === seriesId);
			await component.deferUpdate();
			const result = await confirmInFollowUp(component, {
				title: '예약 메시지를 지울까요?',
				body: `${entry ? `${formatKstDateTime(entry.runAt)} · ${contentSnippet(entry.content, 80)}\n` : ''}반복 예약이면 앞으로 보낼 모든 회차가 함께 지워져요. 되돌릴 수 없어요.`,
				confirmLabel: '지우기',
				cancelLabel: '그대로 둘게요',
				confirmStyle: 'danger'
			});
			if (!result.confirmed) return;
			const removed = await container.scheduledMessages.remove(guildId, seriesId);
			await result.finish(
				notice(
					removed ? `${emoji('success')} 예약을 지웠어요.` : `${emoji('error')} 그 예약을 찾지 못했어요. 이미 보냈거나 지워졌을 수 있어요.`
				)
			);
			entries = await container.scheduledMessages.list(guildId);
			selected = null;
			if (entries.length === 0) {
				await interaction.editReply(scheduledMessageNoticeView(`${emoji('info')} 남은 예약이 없어요.`));
				return;
			}
			await interaction.editReply({ components: [listPanel(entries, selected)], flags: V2, allowedMentions: { parse: [] } });
		},
		onTimeout: async () => {
			await interaction
				.editReply(scheduledMessageNoticeView('이 화면은 시간이 지나 닫았어요. 다시 열려면 `/공지 목록`을 써 주세요.'))
				.catch(() => undefined);
		},
		logger: container.logger
	});
}
