import { createContainer } from '@sirubot/utils';
import { MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, TextDisplayBuilder, type ContainerBuilder } from 'discord.js';
import type { FlightLookup } from '../../application/flightGateway.ts';

export type FlightReplyPayload = {
	components: ContainerBuilder[];
	files: { attachment: Buffer; name: string }[];
	flags: MessageFlags.IsComponentsV2[];
};

function textOnly(text: string): FlightReplyPayload {
	return {
		components: [createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(text))],
		files: [],
		flags: [MessageFlags.IsComponentsV2]
	};
}

export function flightReplyPayload(result: FlightLookup, label: string): FlightReplyPayload {
	if (result.kind === 'not_found') return textOnly(`${label} 편 정보를 찾지 못했어요.`);
	if (result.kind === 'unavailable') return textOnly(result.message);
	if (!result.card) return textOnly(`${result.flight.ident} 카드를 그리지 못했어요.`);
	const updatedAt = Math.floor(result.updatedAt.getTime() / 1000);
	const filename = `${label}.png`;
	const container = createContainer()
		.addMediaGalleryComponents(
			new MediaGalleryBuilder().addItems(
				new MediaGalleryItemBuilder().setURL(`attachment://${filename}`).setDescription(`${label} 항공편 카드`)
			)
		)
		.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# 마지막 업데이트 <t:${updatedAt}:R>`));
	return {
		components: [container],
		files: [{ attachment: result.card, name: filename }],
		flags: [MessageFlags.IsComponentsV2]
	};
}
