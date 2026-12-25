import { UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { DeliveryTrackResult } from '@sirubot/utils/delivery';
import { MessageFlags, type RepliableInteraction } from 'discord.js';
import { GatewayDomainError, trackDelivery } from '../services/dataApiClient.ts';
import { deliveryResultView } from './views/delivery.ts';

async function loadDelivery(carrier: string, trackingNumber: string): Promise<DeliveryTrackResult> {
	try {
		return await trackDelivery(carrier, trackingNumber);
	} catch (error) {
		if (!(error instanceof GatewayDomainError)) throw error;
		throw new UserError({ identifier: error.identifier, message: `${emoji('error')} ${error.message}`, context: { ephemeral: true } });
	}
}

/** defer를 마친 상호작용의 답장에 배송 조회 화면을 그려요. 조회에 실패하면 원래 화면은 그대로 둬요. */
export async function showDelivery(interaction: RepliableInteraction, carrier: string, trackingNumber: string): Promise<void> {
	const result = await loadDelivery(carrier, trackingNumber);
	await interaction.editReply({
		components: [deliveryResultView(result, trackingNumber)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}
