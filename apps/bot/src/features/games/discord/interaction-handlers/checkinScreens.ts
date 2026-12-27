import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { joinCheckin, showCalendar, showRanking } from '../checkinCard.ts';
import { checkinId } from '../customIds.ts';

type ParsedId = NonNullable<ReturnType<typeof checkinId.decode>>;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class CheckinScreensHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		const id = checkinId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ButtonInteraction<'cached'>, id: ParsedId) {
		if (id.action === 'join') return joinCheckin(interaction);
		if (id.action === 'ranking') return showRanking(interaction);
		return showCalendar(interaction, id.action === 'month' ? id.month : undefined);
	}
}
