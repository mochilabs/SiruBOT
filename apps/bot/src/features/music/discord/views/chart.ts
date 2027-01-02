import { createHash } from 'node:crypto';
import { createContainer, emoji } from '@sirubot/utils';
import { chartSongKey, type ChartSong } from '@sirubot/utils/chartMatch';
import { MUSIC_CHARTS, MUSIC_CHART_IDS, type MusicChart } from '@sirubot/utils/charts';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { escapeText } from '../../../../lib/escapeText.ts';
import { lineNumber, truncateText } from '../../../../lib/text.ts';
import { chartId } from '../customIds.ts';
import { clampQueuePage } from '../utils/queueViewId.ts';
import { addTextWithThumbnail } from './play.ts';

const PAGE_SIZE = 10;
const PLAY_COUNTS = [10, 30, 50, 100];

/** 카드를 띄운 뒤 순위가 바뀌어도 고른 곡을 찾을 수 있게 순위 대신 곡으로 만들어요. */
export const chartSongValue = (song: ChartSong): string => createHash('sha256').update(chartSongKey(song)).digest('hex').slice(0, 16);

const select = (customId: string, placeholder: string) => new StringSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder);
const row = <T extends ButtonBuilder | StringSelectMenuBuilder>(...components: T[]) => new ActionRowBuilder<T>().addComponents(components);

export function chartView({ id, entries, fetchedAt }: MusicChart, requestedPage = 1) {
	const totalPages = Math.ceil(entries.length / PAGE_SIZE);
	const page = clampQueuePage(requestedPage, totalPages);
	const songs = entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
	const lines = songs.map(
		({ rank, title, artist }) => `${lineNumber(rank)} **${escapeText(truncateText(title, 50))}**, ${escapeText(truncateText(artist, 30))}`
	);
	const footer = totalPages > 1 ? [`-# ${page}/${totalPages}쪽, 총 ${entries.length}곡`] : [];

	const container = createContainer();
	addTextWithThumbnail(
		container,
		`### ${emoji('chart')} ${MUSIC_CHARTS[id].label}\n-# <t:${Math.floor(fetchedAt / 1000)}:R>에 확인한 순위예요.`,
		entries[0]?.artworkUrl ?? null
	);
	container.addTextDisplayComponents((text) => text.setContent([...lines, ...footer].join('\n')));

	const options = new Map(
		songs.map((song) => [
			chartSongValue(song),
			{ label: truncateText(`#${song.rank} ${song.title}`, 100), description: truncateText(song.artist, 100), value: chartSongValue(song) }
		])
	);
	container.addActionRowComponents(row(select(chartId.encode('song', { chart: id }), '한 곡만 골라서 재생').addOptions([...options.values()])));

	const counts = [...new Set(PLAY_COUNTS.map((count) => Math.min(count, entries.length)))];
	container.addActionRowComponents(
		row(
			...counts.map((count, index) =>
				new ButtonBuilder()
					.setCustomId(chartId.encode('play', { chart: id, count }))
					.setLabel(`${count}위까지 재생`)
					.setStyle(index === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)
			)
		)
	);
	if (totalPages > 1) {
		const pageButton = (target: number, icon: string) =>
			new ButtonBuilder()
				.setCustomId(chartId.encode('page', { chart: id, page: target }))
				.setEmoji(icon)
				.setStyle(ButtonStyle.Secondary);
		container.addActionRowComponents(
			row(
				pageButton(page - 1, emoji('page_prev')).setDisabled(page <= 1),
				pageButton(page + 1, emoji('page_next')).setDisabled(page >= totalPages)
			)
		);
	}
	return container.addActionRowComponents(
		row(
			select(chartId.encode('pick'), '다른 차트 보기').addOptions(
				MUSIC_CHART_IDS.map((value) => ({ label: MUSIC_CHARTS[value].label, value, default: value === id }))
			)
		)
	);
}
