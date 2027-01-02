import { createContainer, emoji } from '@sirubot/utils';
import { MUSIC_CHARTS, MUSIC_CHART_IDS, type MusicChart } from '@sirubot/utils/charts';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { escapeText } from '../../../../lib/escapeText.ts';
import { lineNumber, truncateText } from '../../../../lib/text.ts';
import { chartId } from '../customIds.ts';

const PREVIEW_COUNT = 10;
const PLAY_COUNTS = [10, 30, 50, 100];

export function chartView({ id, entries, fetchedAt }: MusicChart) {
	const lines = entries
		.slice(0, PREVIEW_COUNT)
		.map(({ rank, title, artist }) => `${lineNumber(rank)} **${escapeText(truncateText(title, 50))}**, ${escapeText(truncateText(artist, 30))}`);
	const counts = [...new Set(PLAY_COUNTS.map((count) => Math.min(count, entries.length)))];
	return createContainer()
		.addTextDisplayComponents((text) =>
			text.setContent(
				[`### ${emoji('chart')} ${MUSIC_CHARTS[id].label}`, ...lines, `-# <t:${Math.floor(fetchedAt / 1000)}:R>에 확인한 순위예요.`].join(
					'\n'
				)
			)
		)
		.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(chartId.encode('pick'))
					.setPlaceholder('다른 차트 보기')
					.addOptions(MUSIC_CHART_IDS.map((value) => ({ label: MUSIC_CHARTS[value].label, value, default: value === id })))
			)
		)
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				counts.map((count, index) =>
					new ButtonBuilder()
						.setCustomId(chartId.encode('play', { chart: id, count }))
						.setLabel(`${count}위까지 재생`)
						.setStyle(index === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)
				)
			)
		);
}
