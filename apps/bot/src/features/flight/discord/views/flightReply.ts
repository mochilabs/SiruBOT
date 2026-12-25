import { createContainer, emoji, type FlightEndpoint, type FlightPhase, type FlightStatus } from '@sirubot/utils';
import { MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, TextDisplayBuilder, type ContainerBuilder } from 'discord.js';
import type { FlightLookup } from '../../application/flightGateway.ts';

/** 메시지에 다는 반응이에요. 눌렀을 때 이 이름으로 알아보니 앱 이모지로 바꾸지 않아요. */
export const FLIGHT_EMOJI = '✈️';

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

const PHASE_LABELS: Record<FlightPhase, string> = {
	scheduled: '출발 전',
	departed: '비행 중',
	arrived: '도착',
	cancelled: '결항',
	diverted: '회항'
};

const place = ({ city, iata }: FlightEndpoint) => (city && iata ? `${city} (${iata})` : (city ?? iata));
const updatedLine = (updatedAt: Date) => `-# ${emoji('clock')} <t:${Math.floor(updatedAt.getTime() / 1000)}:R> 기준`;

function flightText(flight: FlightStatus, updatedAt: Date): string {
	const route = [place(flight.origin), place(flight.destination)].filter(Boolean).join(' → ');
	const delay = flight.delayMinutes !== null && flight.delayMinutes >= 5 ? `, ${flight.delayMinutes}분 지연` : '';
	return [`### ${emoji('plane')} ${flight.ident}`, `${PHASE_LABELS[flight.phase]}${delay}`, route, updatedLine(updatedAt)]
		.filter(Boolean)
		.join('\n');
}

export function flightReplyPayload(result: FlightLookup, label: string): FlightReplyPayload {
	if (result.kind === 'not_found') return textOnly(`${emoji('mag')} ${label} 편 정보를 찾지 못했어요.`);
	if (result.kind === 'unavailable') return textOnly(`${emoji('error')} ${result.message}`);
	if (!result.card) return textOnly(flightText(result.flight, result.updatedAt));
	const filename = `${label}.png`;
	const container = createContainer()
		.addMediaGalleryComponents(
			new MediaGalleryBuilder().addItems(
				new MediaGalleryItemBuilder().setURL(`attachment://${filename}`).setDescription(`${label} 항공편 카드`)
			)
		)
		.addTextDisplayComponents(new TextDisplayBuilder().setContent(updatedLine(result.updatedAt)));
	return {
		components: [container],
		files: [{ attachment: result.card, name: filename }],
		flags: [MessageFlags.IsComponentsV2]
	};
}
