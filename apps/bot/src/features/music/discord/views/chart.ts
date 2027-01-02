import { createHash } from 'node:crypto';
import { createContainer, emoji } from '@sirubot/utils';
import { chartSongKey, type ChartSong } from '@sirubot/utils/chartMatch';
import { MUSIC_CHARTS, MUSIC_CHART_IDS, type MusicChart, type MusicChartEntry } from '@sirubot/utils/charts';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { escapeText } from '../../../../lib/escapeText.ts';
import { listRow, pageText } from '../../../../lib/listRow.ts';
import { fitName, fitWidth, lineNumber, textWidth, truncateText } from '../../../../lib/text.ts';
import { chartId } from '../customIds.ts';
import { clampQueuePage } from '../utils/queueViewId.ts';
import { addTextWithThumbnail } from './play.ts';

const PAGE_SIZE = 10;
/** 화살표 두 개와 한 줄에 들어가려면 세 개까지예요. */
const PLAY_COUNTS = [10, 50, 100];
/** 그림 옆에서 한 곡이 한 줄에 들어가는 폭이에요. */
const SONG_WIDTH = 44;
const TITLE_WIDTH = 30;

/** 카드를 띄운 뒤 순위가 바뀌어도 고른 곡을 찾을 수 있게 순위 대신 곡으로 만들어요. */
export const chartSongValue = (song: ChartSong): string => createHash('sha256').update(chartSongKey(song)).digest('hex').slice(0, 16);

const select = (customId: string, placeholder: string) => new StringSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder);
const row = (menu: StringSelectMenuBuilder) => new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);

function songLine({ rank, title, artist }: MusicChartEntry): string {
	const shortTitle = fitWidth(title, TITLE_WIDTH);
	return `${lineNumber(rank)} **${escapeText(shortTitle)}** ${escapeText(fitName(artist, SONG_WIDTH - textWidth(shortTitle)))}`;
}

export function chartView({ id, entries, fetchedAt }: MusicChart, requestedPage = 1) {
	const totalPages = Math.ceil(entries.length / PAGE_SIZE);
	const page = clampQueuePage(requestedPage, totalPages);
	const songs = entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
	const footer = [pageText(page, totalPages), `<t:${Math.floor(fetchedAt / 1000)}:R> 순위`].filter(Boolean).join(', ');

	const container = createContainer();
	addTextWithThumbnail(
		container,
		[`### ${emoji('chart')} ${MUSIC_CHARTS[id].label}`, ...songs.map(songLine), `-# ${footer}`].join('\n'),
		entries[0]?.artworkUrl ?? null
	);

	const counts = [...new Set(PLAY_COUNTS.map((count) => Math.min(count, entries.length)))];
	const playButtons = counts.map((count, index) =>
		new ButtonBuilder()
			.setCustomId(chartId.encode('play', { chart: id, count }))
			.setLabel(`${count}곡 재생`)
			.setStyle(index === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)
	);
	const options = new Map(
		songs.map((song) => [
			chartSongValue(song),
			{ label: truncateText(`#${song.rank} ${song.title}`, 100), description: truncateText(song.artist, 100), value: chartSongValue(song) }
		])
	);
	return container
		.addActionRowComponents(
			listRow({ page, pages: totalPages, turnId: (target) => chartId.encode('page', { chart: id, page: target }), actions: playButtons })
		)
		.addActionRowComponents(row(select(chartId.encode('song', { chart: id }), '한 곡만 골라서 재생').addOptions([...options.values()])))
		.addActionRowComponents(
			row(
				select(chartId.encode('pick'), '다른 차트 보기').addOptions(
					MUSIC_CHART_IDS.filter((value) => value !== id).map((value) => ({ label: MUSIC_CHARTS[value].label, value }))
				)
			)
		);
}
