import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import type { Track } from 'lavalink-client';
import { lineNumber, truncateText } from '../../../../lib/text.ts';
import { recommendId } from '../customIds.ts';

export function recommendView(reference: Track, tracks: readonly Track[]) {
	const lines = tracks.map(
		(track, index) => `${lineNumber(index + 1)} ${truncateText(track.info.title, 60)}, ${truncateText(track.info.author, 30)}`
	);
	const select = new StringSelectMenuBuilder()
		.setCustomId(recommendId.encode('pick'))
		.setPlaceholder('대기열에 넣을 곡을 골라요')
		.setMinValues(1)
		.setMaxValues(tracks.length)
		.addOptions(
			tracks.map((track, index) => ({
				label: truncateText(track.info.title, 100),
				description: truncateText(track.info.author, 100),
				value: String(index)
			}))
		);
	return createContainer()
		.addTextDisplayComponents((text) =>
			text.setContent(
				[
					`### ${emoji('sparkle')} **${truncateText(reference.info.title, 80)}** 다음에 어울리는 곡`,
					...lines,
					'듣고 싶은 곡만 골라 담으세요.'
				].join('\n')
			)
		)
		.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select))
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(recommendId.encode('all'))
					.setLabel(`${tracks.length}곡 모두 넣기`)
					.setEmoji(emoji('inbox_tray'))
					.setStyle(ButtonStyle.Primary),
				new ButtonBuilder()
					.setCustomId(recommendId.encode('more'))
					.setLabel('다른 추천')
					.setEmoji(emoji('repeat'))
					.setStyle(ButtonStyle.Secondary)
			)
		);
}
