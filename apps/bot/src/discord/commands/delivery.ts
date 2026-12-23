import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { DeliveryError, normalizeTrackingNumber } from '@sirubot/utils/delivery';
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	AutocompleteInteraction,
	ButtonBuilder,
	ButtonStyle,
	ChatInputCommandInteraction,
	MessageFlags,
	type ButtonInteraction
} from 'discord.js';
import { createComponentSession } from '../../lib/componentSession.ts';
import { deliveryId } from '../customIds.ts';
import { deliveryResultView } from '../views/delivery.ts';
import { GatewayDomainError, searchDeliveryCarriers, trackDelivery } from '../../services/dataApiClient.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'delivery',
	description: 'Track a parcel delivery.',
	fullCategory: ['일반']
})
export class DeliveryCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '택배' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '택배 배송 상태를 조회해요.' })
				.addStringOption((option) =>
					option
						.setName('carrier')
						.setNameLocalizations({ ko: '택배사' })
						.setDescription('Carrier name (e.g. CJ Logistics)')
						.setDescriptionLocalizations({ ko: '택배사 이름 (예: cj대한통운, 한진택배, 우체국)' })
						.setRequired(true)
						.setAutocomplete(true)
				)
				.addStringOption((option) =>
					option
						.setName('tracking_number')
						.setNameLocalizations({ ko: '운송장번호' })
						.setDescription('Tracking number')
						.setDescriptionLocalizations({ ko: '운송장번호' })
						.setRequired(true)
				);
		});
	}

	public override async autocompleteRun(interaction: AutocompleteInteraction) {
		const focused = interaction.options.getFocused();
		const carriers = await searchDeliveryCarriers(focused).catch(() => []);
		await interaction.respond(
			carriers.slice(0, 25).map((carrier) => ({
				name: carrier.name.length > 100 ? `${carrier.name.slice(0, 99)}…` : carrier.name,
				value: carrier.id
			}))
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const carrierHint = interaction.options.getString('carrier', true);
		const trackingNumber = normalizeTrackingNumber(interaction.options.getString('tracking_number', true));

		if (!trackingNumber) {
			throw new UserError({
				identifier: 'delivery_tracking_required',
				message: `${emoji('error')} 운송장번호를 입력해 주세요.`,
				context: { ephemeral: true }
			});
		}

		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		try {
			let result = await trackDelivery(carrierHint, trackingNumber);
			const render = (withRefresh: boolean) => {
				const view = deliveryResultView(result, trackingNumber);
				if (withRefresh) {
					view.addActionRowComponents(
						new ActionRowBuilder<ButtonBuilder>().addComponents(
							new ButtonBuilder()
								.setCustomId(deliveryId.encode('refresh'))
								.setLabel('새로고침')
								.setEmoji('🔄')
								.setStyle(ButtonStyle.Secondary)
						)
					);
				}
				return view;
			};
			const message = await interaction.editReply({
				components: [render(true)],
				flags: [MessageFlags.IsComponentsV2]
			});
			createComponentSession<ButtonInteraction>(message, {
				owner: { userId: interaction.user.id },
				time: 5 * 60_000,
				idle: 2 * 60_000,
				onCollect: async (component) => {
					await component.deferUpdate();
					try {
						result = await trackDelivery(carrierHint, trackingNumber);
						await interaction.editReply({ components: [render(true)], flags: [MessageFlags.IsComponentsV2] });
					} catch {
						// Keep the previous result if refresh fails.
					}
				},
				onTimeout: async () => {
					await interaction.editReply({ components: [render(false)], flags: [MessageFlags.IsComponentsV2] }).catch(() => undefined);
				},
				logger: this.container.logger
			});
		} catch (error) {
			if (error instanceof DeliveryError || error instanceof GatewayDomainError) {
				throw new UserError({
					identifier: error.identifier,
					message: `${emoji('error')} ${error.message}`,
					context: { ephemeral: true }
				});
			}
			throw error;
		}
	}
}
