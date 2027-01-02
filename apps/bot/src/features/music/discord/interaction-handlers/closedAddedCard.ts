import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ComponentType, MessageFlags, type APIContainerComponent, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { commandCode } from '../../../../lib/commandMention.ts';
import { notice } from '../../../../lib/notice.ts';
import { addedTrackId, playlistAddId } from '../customIds.ts';

type CardComponent = ButtonInteraction | StringSelectMenuInteraction;

/** 곡 추가 카드는 봇이 다시 켜지면 버튼을 받을 곳이 없어요. 누르면 버튼을 걷어내고 알려줘요. */
@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class ClosedAddedCardHandler extends InteractionHandler {
	public override parse(interaction: CardComponent) {
		const ours = addedTrackId.decode(interaction.customId) !== null || playlistAddId.decode(interaction.customId) !== null;
		return ours && !this.container.sessionMessages.has(interaction.message.id) ? this.some() : this.none();
	}

	public override async run(interaction: CardComponent) {
		const card = interaction.message.components[0]!.toJSON() as APIContainerComponent;
		await interaction.update({
			components: [{ ...card, components: card.components.filter((child) => child.type !== ComponentType.ActionRow) }],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
		await interaction.followUp({
			components: [
				notice(`${emoji('clock')} 이 카드의 버튼은 닫혔어요. 넣은 곡은 ${commandCode('queue', '으로/로')} 확인하고 바꿀 수 있어요.`)
			],
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
		});
	}
}
