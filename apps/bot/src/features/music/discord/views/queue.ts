import { createContainer, emoji, formatTime, formatTimeToKorean, formatTrack } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	type APISelectMenuOption,
	type OverflowMenuBuilder
} from 'discord.js';
import type { Player, Track, UnresolvedTrack } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { requesterIdOf } from '../../lavalink/requester.ts';
import { josa } from '../../../../lib/josa.ts';
import { listRow } from '../../../../lib/listRow.ts';
import { overflowMenu, type MenuItem } from '../../../../lib/overflowMenu.ts';
import { lineNumber, truncateText } from '../../../../lib/text.ts';
import { queueSelectionValue, queueVersion } from '../utils/queueSelection.ts';
import { clampQueuePage, queueViewId } from '../utils/queueViewId.ts';

type QueueTrack = Track | UnresolvedTrack;

export const QUEUE_PAGE_SIZE = 10;
const QUICK_MOVE_POSITIONS = 10;
export const MOVE_TO = { first: 'first', last: 'last', custom: 'custom' } as const;

export const queuePages = (player: Player | undefined): number =>
	player ? Math.max(1, Math.ceil(getUserQueuedTracks(player).length / QUEUE_PAGE_SIZE)) : 1;
export const queuePageOf = (index: number): number => Math.floor(index / QUEUE_PAGE_SIZE) + 1;

const row = <T extends ButtonBuilder | StringSelectMenuBuilder | OverflowMenuBuilder>(...components: T[]) =>
	new ActionRowBuilder<T>().addComponents(components);
const countBy = (tracks: QueueTrack[], requesterId: string) => tracks.filter((track) => requesterIdOf(track as Track) === requesterId).length;
const button = (customId: string, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);

/** 영상을 아직 안 찾은 차트 곡은 길이를 몰라요. */
function lengthSuffix(track: QueueTrack): string {
	return track.info.duration === undefined ? '' : ` (${lengthText(track)})`;
}

function lengthText(track: QueueTrack): string {
	return track.info.isStream ? 'LIVE' : formatTime((track.info.duration ?? 0) / 1000);
}

function titleText(track: QueueTrack): string {
	return track.info.title || '(제목 없음)';
}

export interface QueueListProps {
	player: Player;
	page: number;
	ownerId: string;
	feedback?: string;
}

export function queueList({ player, page: requestedPage, ownerId, feedback }: QueueListProps) {
	const tracks = getUserQueuedTracks(player);
	const totalPages = queuePages(player);
	const page = clampQueuePage(requestedPage, totalPages);
	const start = (page - 1) * QUEUE_PAGE_SIZE;
	const pageTracks = tracks.slice(start, start + QUEUE_PAGE_SIZE);
	const knownMs = tracks.reduce((sum, track) => sum + (track.info.duration || 0), 0);
	const atLeast = tracks.some((track) => track.info.duration === undefined) ? ' 이상' : '';
	const remaining = knownMs > 0 || !atLeast ? `${formatTimeToKorean(knownMs / 1000)}${atLeast} 남음` : null;

	const lines = pageTracks.map(
		(track, index) =>
			`${lineNumber(start + index + 1)} ${formatTrack(track as Track, { showLength: false, withMarkdownURL: true, cleanTitle: true })}${lengthSuffix(track)}`
	);
	const footer = [`총 ${tracks.length}곡`, remaining].filter(Boolean).join(', ');

	const container = createContainer();
	if (feedback) container.addTextDisplayComponents((text) => text.setContent(feedback));
	container.addTextDisplayComponents((text) => text.setContent([`### ${emoji('queue')} 대기열 목록`, ...lines, `-# ${footer}`].join('\n')));

	const removals: MenuItem[] = [
		{ label: '비우기', icon: emoji('trash'), danger: true, to: { customId: queueViewId.encode('clear', { ownerId, page }) } }
	];
	if (countBy(tracks, ownerId) >= 2) {
		removals.unshift({ label: '내 곡 모두 빼기', icon: emoji('user'), to: { customId: queueViewId.encode('mine', { ownerId, page }) } });
	}
	const shuffle = {
		label: '셔플',
		icon: emoji('shuffle'),
		disabled: tracks.length < 2,
		to: { customId: queueViewId.encode('shuffle', { ownerId, page }) }
	};
	const actions = [button(queueViewId.encode('add', { ownerId, page }), '노래 추가', ButtonStyle.Primary).setEmoji(emoji('inbox_tray'))];
	const menu = overflowMenu({ items: [shuffle, ...removals] });
	container.addActionRowComponents(
		listRow({
			page,
			pages: totalPages,
			turnId: (target) => queueViewId.encode('page', { ownerId, page: target }),
			jumpId: queueViewId.encode('pageOpen', { ownerId, page }),
			actions,
			menu
		})
	);

	const version = queueVersion(player);
	if (pageTracks.length > 0) {
		container.addActionRowComponents(
			row(
				new StringSelectMenuBuilder()
					.setCustomId(queueViewId.encode('sel', { ownerId, page }))
					.setPlaceholder('곡을 고르면 옮기거나 뺄 수 있어요')
					.addOptions(
						pageTracks.map((track, index) => ({
							label: truncateText(`#${start + index + 1} ${titleText(track)}`, 100),
							value: queueSelectionValue(player, start + index, version),
							description: truncateText(`${track.info.author ?? '알 수 없음'}${lengthSuffix(track)}`, 100)
						}))
					)
			)
		);
	}
	return container;
}

function moveOptions(index: number, total: number): Pick<APISelectMenuOption, 'label' | 'value'>[] {
	const position = index + 1;
	const between = Array.from({ length: Math.min(total - 1, QUICK_MOVE_POSITIONS) - 1 }, (_, offset) => offset + 2);
	return [
		...(position > 1 ? [{ label: '맨 앞으로', value: MOVE_TO.first }] : []),
		...between.filter((target) => target !== position).map((target) => ({ label: `${target}번째`, value: String(target) })),
		...(position < total ? [{ label: '맨 뒤로', value: MOVE_TO.last }] : []),
		...(total - 1 > QUICK_MOVE_POSITIONS ? [{ label: '번호 직접 쓰기', value: MOVE_TO.custom }] : [])
	];
}

export function queueTrackView({ player, index, ownerId }: { player: Player; index: number; ownerId: string }) {
	const tracks = getUserQueuedTracks(player);
	const track = tracks[index]!;
	const picked = { ownerId, page: queuePageOf(index), token: queueSelectionValue(player, index) };
	const container = createContainer().addTextDisplayComponents((text) =>
		text.setContent(
			[
				`### ${emoji('music_note')} ${formatTrack(track as Track, { showLength: false, withMarkdownURL: true, cleanTitle: true })}`,
				`대기열 ${index + 1}번째${lengthSuffix(track)}`
			].join('\n')
		)
	);
	if (tracks.length > 1) {
		container.addActionRowComponents(
			row(
				new StringSelectMenuBuilder()
					.setCustomId(queueViewId.encode('mv', picked))
					.setPlaceholder('옮길 자리를 골라요')
					.addOptions(moveOptions(index, tracks.length))
			)
		);
	}
	const requesterId = requesterIdOf(track as Track);
	const removeTheirs =
		requesterId !== null && requesterId !== ownerId && countBy(tracks, requesterId) >= 2
			? [
					overflowMenu({
						items: [
							{
								label: '이 사람 곡 모두 빼기',
								icon: emoji('trash'),
								danger: true,
								to: { customId: queueViewId.encode('rmUser', picked) }
							}
						]
					})
				]
			: [];
	return container.addActionRowComponents(
		row<ButtonBuilder | OverflowMenuBuilder>(
			button(queueViewId.encode('jump', picked), '이 곡부터 재생', ButtonStyle.Primary),
			button(queueViewId.encode('rm', picked), '빼기'),
			button(queueViewId.encode('page', { ownerId, page: picked.page }), '목록으로'),
			...removeTheirs
		)
	);
}

export function queueMoveModal(view: { ownerId: string; page: number; token: string }, total: number): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(queueViewId.encode('moveForm', view))
		.setTitle('곡 옮기기')
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId(queueViewId.encode('movePosition'))
					.setLabel('몇 번째로 옮길까요?')
					.setPlaceholder(`1~${total}`)
					.setStyle(TextInputStyle.Short)
					.setMaxLength(5)
			)
		);
}

export function queueEmpty({ ownerId, canRecommend, feedback }: { ownerId: string; canRecommend: boolean; feedback?: string }) {
	const view = { ownerId, page: 1 };
	const buttons = [button(queueViewId.encode('add', view), '노래 추가', ButtonStyle.Primary).setEmoji(emoji('inbox_tray'))];
	if (canRecommend) buttons.push(button(queueViewId.encode('recommend', view), '추천 곡 보기').setEmoji(emoji('sparkle')));
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent([feedback, `${emoji('inbox_tray')} 대기열이 비어 있어요.`].filter(Boolean).join('\n')))
		.addActionRowComponents(row(...buttons));
}

const shortTitle = (track: QueueTrack) => truncateText(titleText(track), 100);

export function queueRemovedText(track: QueueTrack): string {
	const title = shortTitle(track);
	return `${emoji('trash')} **${title}**${josa(title, '을/를')} 대기열에서 뺐어요.`;
}

export function queueMovedText(track: QueueTrack, to: number): string {
	const title = shortTitle(track);
	return `${emoji('success')} **${title}**${josa(title, '을/를')} ${to}번째로 옮겼어요.`;
}

export const queueOwnRemovedText = (count: number): string => `${emoji('trash')} 내가 넣은 **${count}곡**을 대기열에서 뺐어요.`;
export const queueShuffledText = (count: number): string => `${emoji('shuffle')} 대기열의 **${count}곡**을 섞었어요.`;
export const queueClearedText = (count: number): string => `${emoji('trash')} 대기열의 **${count}곡**을 비웠어요.`;
