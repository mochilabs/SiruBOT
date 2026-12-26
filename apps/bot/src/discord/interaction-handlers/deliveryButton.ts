import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { deliveryId } from '../customIds.ts';
import { showDelivery } from '../deliveryCard.ts';

type ParsedId = NonNullable<ReturnType<typeof deliveryId.decode>>;

/** 조회 결과는 연 사람에게만 보이는 메시지라서 누른 사람을 따로 확인하지 않아요. */
@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class DeliveryButtonHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		const id = deliveryId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ButtonInteraction, id: ParsedId) {
		await interaction.deferUpdate();
		await showDelivery(interaction, id.carrier, id.number);
	}
}
