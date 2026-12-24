import { container } from '@sapphire/framework';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
	StringSelectMenuBuilder,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type SlashCommandSubcommandBuilder,
	type StringSelectMenuInteraction
} from 'discord.js';
import { emoji } from '@sirubot/utils';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import { clipChoiceName } from '../../../../lib/autocomplete.ts';
import { giveawayManageId } from '../customIds.ts';

export const name = 'manage';
export const ko = '관리';
export const description = '진행 중인 나눔을 목록에서 골라 마감하거나 취소해요.';
export const descriptionEn = 'Pick a running giveaway from a list to end or cancel it.';
export const preconditions: string[] = ['ManageGuild'];

const SELECT_ID = giveawayManageId.encode('select');
const END_ID = giveawayManageId.encode('end');
const CANCEL_ID = giveawayManageId.encode('cancel');
const V2 = [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

interface Row {
	id: string;
	prize: string;
}

function panelView(rows: Row[], selected: string | null, banner?: string) {
	const lines = [
		`### ${emoji('party')} 나눔 관리`,
		rows.length > 0 ? `진행 중인 나눔 ${rows.length}개예요. 목록에서 골라 주세요.` : '진행 중인 나눔이 없어요. `/나눔 시작`으로 열 수 있어요.'
	];
	if (banner) lines.unshift(banner, '');
	const view = notice(lines.join('\n'));
	if (rows.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(SELECT_ID)
					.setPlaceholder('나눔을 골라요')
					.addOptions(rows.map((row) => ({ label: clipChoiceName(row.prize), value: row.id, default: row.id === selected })))
			)
		);
		view.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder().setCustomId(END_ID).setLabel('지금 마감').setStyle(ButtonStyle.Primary).setDisabled(!selected),
				new ButtonBuilder().setCustomId(CANCEL_ID).setLabel('나눔 취소').setStyle(ButtonStyle.Danger).setDisabled(!selected)
			)
		);
	}
	return view;
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const guildId = interaction.guildId;
	const load = () =>
		container.giveaways.listForAutocomplete(guildId, ['running']).then((rows) => rows.map((row) => ({ id: row.id, prize: row.prize })));
	let rows = await load();
	let selected: string | null = null;
	const message = await interaction.editReply({ components: [panelView(rows, selected)], flags: V2, allowedMentions: { parse: [] } });

	const refresh = async (banner?: string) => {
		rows = await load();
		if (!rows.some((row) => row.id === selected)) selected = null;
		await interaction.editReply({ components: [panelView(rows, selected, banner)], flags: V2, allowedMentions: { parse: [] } });
	};

	createComponentSession<ButtonInteraction | StringSelectMenuInteraction>(message, {
		owner: { userId: interaction.user.id },
		time: 10 * 60_000,
		idle: 3 * 60_000,
		onCollect: async (component) => {
			if (component.componentType === ComponentType.StringSelect) {
				selected = component.values[0] ?? null;
				await component.update({ components: [panelView(rows, selected)], flags: V2 });
				return;
			}
			if (!selected) return;
			const giveawayId = selected;
			const ending = component.customId === END_ID;
			await component.deferUpdate();
			const result = await confirmInFollowUp(component, {
				title: ending ? '나눔을 지금 마감할까요?' : '나눔을 취소할까요?',
				body: ending ? '바로 마감하고 당첨자를 뽑아 발표해요. 되돌릴 수 없어요.' : '추첨 없이 나눔을 취소해요. 되돌릴 수 없어요.',
				confirmLabel: ending ? '마감하기' : '취소하기',
				cancelLabel: '그대로 둘게요',
				confirmStyle: 'danger'
			});
			if (!result.confirmed) return;
			const outcome = ending ? await container.giveaways.endNow(guildId, giveawayId) : await container.giveaways.cancel(guildId, giveawayId);
			const done = outcome === 'ended' || outcome === 'cancelled';
			await result.finish(
				notice(
					done
						? `${emoji('success')} ${ending ? '마감하고 당첨자를 뽑았어요.' : '나눔을 취소했어요.'}`
						: `${emoji('error')} 진행 중인 그 나눔을 찾지 못했어요.`
				)
			);
			await refresh();
		},
		onTimeout: async () => {
			await interaction
				.editReply({ components: [notice('이 화면은 시간이 지나 닫았어요. 다시 열려면 `/나눔 관리`를 써 주세요.')], flags: V2 })
				.catch(() => undefined);
		},
		logger: container.logger
	});
}
