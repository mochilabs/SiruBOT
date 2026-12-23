import { emoji, createContainer, formatTrack, formatTimeToKorean, formatTime } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, TextDisplayBuilder } from 'discord.js';
import { Player, Track, UnresolvedTrack } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { truncateText } from '../../../../lib/text.ts';
import { queueSelectionValue, queueVersion } from '../utils/queueSelection.ts';
import { queueViewId, QUEUE_VIEW_INDICATOR_ID } from '../utils/queueViewId.ts';
import { josa } from '../../../../lib/josa.ts';

type QueueViewProps = {
	player: Player;
	page: number;
	totalPages: number;
	authorId: string;
	selectedIndex?: number | null;
};

export const QUEUE_PAGE_SIZE = 10;

export function queueList({ player, page, totalPages, authorId, selectedIndex = null }: QueueViewProps) {
	const containerComponent = createContainer();
	const tracks = getUserQueuedTracks(player);
	const start = (page - 1) * QUEUE_PAGE_SIZE;
	const pageTracks = tracks.slice(start, start + QUEUE_PAGE_SIZE);

	const lines = pageTracks.map((track, index) => {
		return `\`#${start + index + 1}\` ${formatTrack(track as Track, {
			showLength: true,
			withMarkdownURL: true,
			cleanTitle: true
		})}`;
	});

	const queuedDuration = tracks.reduce((acc, track) => acc + (track.info.duration || 0), 0);
	const totalDuration = formatTimeToKorean(queuedDuration / 1000);

	const content = [
		`### ${emoji('scroll')} 대기열 목록`,
		...lines,
		``,
		`-# 페이지 ${page}/${totalPages} | 총 ${tracks.length}곡 | ${totalDuration} 남음`
	].join('\n');

	containerComponent.addTextDisplayComponents(new TextDisplayBuilder().setContent(content));

	const version = queueVersion(player);
	const selectMenu = new StringSelectMenuBuilder()
		.setCustomId(queueViewId.encode('sel', { ownerId: authorId, page }))
		.setPlaceholder('곡을 선택하세요')
		.setMinValues(1)
		.setMaxValues(1)
		.addOptions(
			pageTracks.map((track, index) => {
				const globalIndex = start + index;
				return {
					label: truncateText(`#${globalIndex + 1} ${(track as Track).info.title ?? '(제목 없음)'}`, 100),
					value: queueSelectionValue(player, globalIndex, version),
					description: truncateText(
						`${(track as Track).info.author ?? '알 수 없음'} · ${formatTime(((track as Track).info.duration ?? 0) / 1000)}`,
						100
					),
					default: selectedIndex === globalIndex
				};
			})
		);

	containerComponent.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu));

	const selectedToken = selectedIndex === null ? null : queueSelectionValue(player, selectedIndex, version);
	const jumpButton = new ButtonBuilder()
		.setCustomId(queueViewId.encode('jump', { ownerId: authorId, page, token: selectedToken }))
		.setEmoji(emoji('arrow_forward'))
		.setLabel('선택한 곡부터 재생')
		.setDisabled(selectedIndex === null)
		.setStyle(ButtonStyle.Secondary);

	const removeButton = new ButtonBuilder()
		.setCustomId(queueViewId.encode('rm', { ownerId: authorId, page, token: selectedToken }))
		.setDisabled(selectedIndex === null)
		.setEmoji(emoji('trash'))
		.setLabel('선택한 곡 제거')
		.setStyle(ButtonStyle.Danger);

	const shuffleButton = new ButtonBuilder()
		.setCustomId(queueViewId.encode('shuffle', { ownerId: authorId, page }))
		.setDisabled(tracks.length < 2)
		.setEmoji(emoji('shuffle'))
		.setLabel('셔플')
		.setStyle(ButtonStyle.Secondary);

	const clearButton = new ButtonBuilder()
		.setCustomId(queueViewId.encode('clear', { ownerId: authorId, page }))
		.setDisabled(tracks.length === 0)
		.setEmoji(emoji('trash'))
		.setLabel('비우기')
		.setStyle(ButtonStyle.Danger);

	containerComponent.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(jumpButton, removeButton, shuffleButton, clearButton)
	);

	if (totalPages > 1) {
		const prevButton = new ButtonBuilder()
			.setCustomId(queueViewId.encode('page', { ownerId: authorId, page: Math.max(0, page - 1) }))
			.setEmoji(emoji('arrow_back'))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(page <= 1);

		const nextButton = new ButtonBuilder()
			.setCustomId(queueViewId.encode('page', { ownerId: authorId, page: page + 1 }))
			.setEmoji(emoji('arrow_forward'))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(page >= totalPages);

		const pageIndicator = new ButtonBuilder()
			.setCustomId(QUEUE_VIEW_INDICATOR_ID)
			.setLabel(`${page} / ${totalPages}`)
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(true);

		containerComponent.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(prevButton, pageIndicator, nextButton));
	}

	return containerComponent;
}

export function queueEmpty() {
	return createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji('inbox_tray')} 대기열이 비어 있어요.`));
}

export function queueShuffled({ count }: { count: number }) {
	return createContainer().addTextDisplayComponents(
		new TextDisplayBuilder().setContent(`${emoji('shuffle')} 대기열의 **${count}곡**을 셔플했어요.`)
	);
}

export function queueCleared({ count }: { count: number }) {
	return createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji('trash')} 대기열의 **${count}곡**을 비웠어요.`));
}

export function queueRemoved({ track, position }: { track: Track | UnresolvedTrack; position: number }) {
	return createContainer().addTextDisplayComponents(
		new TextDisplayBuilder().setContent(
			`${emoji('trash')} \`#${position}\` **${track.info.title}**${josa(track.info.title, '을/를')} 대기열에서 제거했어요.`
		)
	);
}

export function queueMoved({ track, from, to }: { track: Track | UnresolvedTrack; from: number; to: number }) {
	return createContainer().addTextDisplayComponents(
		new TextDisplayBuilder().setContent(
			`${emoji('arrow_up')} **${track.info.title}**${josa(track.info.title, '을/를')} \`#${from}\` → \`#${to}\`(으)로 이동했어요.`
		)
	);
}
