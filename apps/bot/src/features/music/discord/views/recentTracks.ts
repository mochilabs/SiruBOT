import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, StringSelectMenuBuilder } from 'discord.js';
import { lineNumber, truncateText } from '../../../../lib/text.ts';
import { panelId } from '../customIds.ts';

export interface RecentTrack {
	id: string;
	title: string;
	artist: string;
	playedAt: Date;
}

export function recentTracksView(tracks: readonly RecentTrack[]) {
	const lines = tracks.map(
		(track, index) => `${lineNumber(index + 1)} ${truncateText(track.title, 60)}, <t:${Math.floor(track.playedAt.getTime() / 1000)}:R>`
	);
	const select = new StringSelectMenuBuilder()
		.setCustomId(panelId.encode('recent'))
		.setPlaceholder('다시 들을 곡을 골라요')
		.setMinValues(1)
		.setMaxValues(tracks.length)
		.addOptions(
			tracks.map((track) => ({
				label: truncateText(track.title, 100),
				description: truncateText(track.artist, 100) || undefined,
				value: track.id
			}))
		);
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent([`### ${emoji('clock')} 이 서버에서 최근 들은 곡`, ...lines].join('\n')))
		.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select));
}
