import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { ButtonInteraction, MenuActionItemInteraction, StringSelectMenuInteraction } from 'discord.js';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { assertCanManageGuild } from '../../../../lib/manageGuild.ts';
import { notice } from '../../../../lib/notice.ts';
import { createAnnouncement, emptyAnnouncement, findAnnouncement, showAnnounceDetail, showAnnounceList } from '../announcePanel.ts';
import { announceListId } from '../customIds.ts';
import { deleteConfirmation } from '../views/scheduledMessageViews.ts';

type ManageInteraction = ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
type ParsedId = NonNullable<ReturnType<typeof announceListId.decode>>;

const GONE = `${emoji('info')} 이미 보냈거나 지워진 예약이에요.`;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class AnnounceManageHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | MenuActionItemInteraction | StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const id = announceListId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ManageInteraction, id: ParsedId) {
		assertCanManageGuild(interaction);
		if (id.action === 'create') return createAnnouncement(interaction, emptyAnnouncement());
		await interaction.deferUpdate();
		switch (id.action) {
			case 'list':
				return showAnnounceList(interaction);
			case 'select':
				return showAnnounceDetail(interaction, (interaction as StringSelectMenuInteraction<'cached'>).values[0]!);
			case 'delete':
				return this.remove(interaction, id.id);
		}
	}

	private async remove(interaction: ManageInteraction, seriesId: string): Promise<void> {
		const entry = await findAnnouncement(interaction.guildId, seriesId);
		if (!entry) return showAnnounceList(interaction, GONE);
		const answer = await confirmInFollowUp(interaction, deleteConfirmation(entry));
		if (!answer.confirmed) return;
		const removed = await this.container.scheduledMessages.remove(interaction.guildId, seriesId);
		await answer.finish(notice(removed ? `${emoji('success')} 예약을 지웠어요.` : GONE));
		await showAnnounceList(interaction);
	}
}
