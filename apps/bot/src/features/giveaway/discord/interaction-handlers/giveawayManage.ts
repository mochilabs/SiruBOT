import { randomUUID } from 'node:crypto';
import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type MenuActionItemInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { assertCanManageGuild, canManageGuild, missingPermissionMessage } from '../../../../lib/manageGuild.ts';
import { notice } from '../../../../lib/notice.ts';
import { emptyGiveawaySetup, parseSetupWinners } from '../../application/giveawaySetup.ts';
import { giveawayManageId } from '../customIds.ts';
import { showGiveawayDetail, showGiveawayList } from '../giveawayPanel.ts';
import { askGiveawayDraft, openGiveawayDraft } from '../giveawaySetupSession.ts';
import { giveawayCloseConfirmation, giveawayRerollModal, REROLL_COUNT_FIELD } from '../views/giveawayManageView.ts';

type ManageInteraction = ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
type ParsedId = NonNullable<ReturnType<typeof giveawayManageId.decode>>;

const FORM_MS = 5 * 60_000;
const GONE = `${emoji('info')} 이미 지워졌거나 끝난 나눔이에요.`;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class GiveawayManageHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | MenuActionItemInteraction | StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const id = giveawayManageId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ManageInteraction, id: ParsedId) {
		assertCanManageGuild(interaction);
		switch (id.action) {
			case 'list':
				await interaction.deferUpdate();
				return showGiveawayList(interaction);
			case 'select':
				await interaction.deferUpdate();
				return showGiveawayDetail(interaction, (interaction as StringSelectMenuInteraction<'cached'>).values[0]!);
			case 'create':
				return this.create(interaction);
			case 'end':
			case 'cancel':
				return this.close(interaction, id.id, id.action);
			case 'reroll':
				return this.reroll(interaction, id.id);
			case 'form':
				return;
		}
	}

	private async create(interaction: ManageInteraction): Promise<void> {
		const state = emptyGiveawaySetup(interaction.channelId);
		const answer = await askGiveawayDraft(interaction, state);
		if (!answer) return;
		if (!canManageGuild(answer.submitted)) {
			await answer.submitted.reply({
				components: [notice(missingPermissionMessage())],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}
		await answer.submitted.deferUpdate();
		await openGiveawayDraft(answer.submitted, state, answer.problem);
	}

	private async close(interaction: ManageInteraction, giveawayId: string, action: 'end' | 'cancel'): Promise<void> {
		await interaction.deferUpdate();
		const { guildId } = interaction;
		const giveaway = await this.container.giveaways.find(guildId, giveawayId);
		if (giveaway?.status !== 'running') return showGiveawayDetail(interaction, giveawayId, GONE);

		const answer = await confirmInFollowUp(interaction, giveawayCloseConfirmation(giveaway, action));
		if (!answer.confirmed) return;
		try {
			const outcome =
				action === 'end'
					? await this.container.giveaways.endNow(guildId, giveawayId)
					: await this.container.giveaways.cancel(guildId, giveawayId);
			const done = outcome === 'ended' || outcome === 'cancelled';
			const message = action === 'end' ? '마감하고 당첨자를 뽑았어요.' : '나눔을 취소했어요.';
			await answer.finish(notice(done ? `${emoji('success')} ${message}` : GONE));
		} catch (error) {
			if (!(error instanceof AppError)) throw error;
			await answer.finish(notice(`${emoji('error')} ${error.userMessage}`));
		}
		await showGiveawayList(interaction);
	}

	private async reroll(interaction: ManageInteraction, giveawayId: string): Promise<void> {
		const giveaway = await this.container.giveaways.find(interaction.guildId, giveawayId);
		if (giveaway?.status !== 'ended') {
			await interaction.deferUpdate();
			return showGiveawayDetail(interaction, giveawayId, GONE);
		}
		const formId = giveawayManageId.encode('form', { formId: randomUUID() });
		await interaction.showModal(giveawayRerollModal(formId, giveaway.prize));
		const submitted = await interaction
			.awaitModalSubmit({ time: FORM_MS, filter: (s) => s.user.id === interaction.user.id && s.customId === formId })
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
		await showGiveawayDetail(
			submitted,
			giveawayId,
			await this.drawAgain(interaction.guildId, giveawayId, submitted.fields.getTextInputValue(REROLL_COUNT_FIELD))
		);
	}

	private async drawAgain(guildId: string, giveawayId: string, text: string): Promise<string> {
		const count = parseSetupWinners(text);
		if (!count.ok) return `${emoji('error')} ${count.message}`;
		try {
			const { winnerIds } = await this.container.giveaways.reroll(guildId, giveawayId, count.value);
			return `${emoji('success')} 새 당첨자 ${winnerIds.length}명을 뽑아 발표했어요.`;
		} catch (error) {
			if (error instanceof AppError) return `${emoji('error')} ${error.userMessage}`;
			throw error;
		}
	}
}
