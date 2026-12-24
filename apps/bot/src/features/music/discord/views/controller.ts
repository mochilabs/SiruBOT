import { createContainer, createThumbnail, emoji, emojiProgressBar, formatTime, removeEmojis, volumeToEmoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	escapeMarkdown,
	SectionBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder
} from 'discord.js';
import { Track } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { describeFilterState } from './filter.ts';
import { nextRepeatMode, repeatEmoji } from './repeat.ts';
import { autoplayEmoji } from './related.ts';
import { playerMenuRow } from './playerMenu.ts';
import { controllerId } from '../customIds.ts';
import { RELATED_TRACK_REQUESTER_ID, TTS_CLIP_REQUESTER_ID } from '../../lavalink/requester.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import type { PanelLyricFrame } from '../../lavalink/player/lyricCues.ts';
import { nowPlayingTrack } from '../../lavalink/player/nowPlaying.ts';
import { chapterPickValue, currentChapterIndex } from '../../lavalink/player/chapters.ts';
import { webPlayerButton } from '../../../../lib/dashboardLink.ts';
import { truncateText } from '../../../../lib/text.ts';

const MAX_TRACK_URL_LENGTH = 70;

/** 한 줄에 놓인 항목은 다음 항목의 아이콘과 띄어쓰기로 나눠요. */
const GAP = '  ';

const NEXT_TITLE_MAX = 24;

const UP_NEXT_LIMIT = { pinned: 5, normal: 3 };

const LYRIC_MAX = { current: 60, other: 40 };

/**
 * 고정 패널의 줄마다 정해 둔 컴포넌트 ID예요. 비워 두면 디스코드가 앞에서부터 번호를 매겨서,
 * 가사 칸이 생길 때 아래 버튼과 메뉴의 번호가 모두 밀려요.
 */
const PINNED_ROW_IDS = { playback: 100, sound: 110, chapter: 120, menu: 130, queue: 140 };

/** 디스코드 셀렉트 메뉴 옵션 상한 */
const CHAPTER_OPTION_LIMIT = 25;

/** 25개를 넘으면 현재 챕터가 가운데 오도록 25개만 잘라 보여줘요. 컨트롤러는 챕터가 바뀔 때 다시 그려져 창도 따라가요. */
export function chapterWindow(total: number, currentIndex: number | null): { start: number; end: number } {
	if (total <= CHAPTER_OPTION_LIMIT) return { start: 0, end: total };
	const center = currentIndex ?? 0;
	const start = Math.max(0, Math.min(center - Math.floor(CHAPTER_OPTION_LIMIT / 2), total - CHAPTER_OPTION_LIMIT));
	return { start, end: start + CHAPTER_OPTION_LIMIT };
}

/**
 * 챕터 셀렉트 메뉴. 현재 챕터는 기본 선택값이 아니라 placeholder로 보여줘요 —
 * 기본 선택된 옵션은 다시 고를 수 없어서, 그러면 지금 챕터를 처음부터 다시 듣기가 막혀요.
 */
export function chapterSelectRow(player: CustomPlayer): ActionRowBuilder<StringSelectMenuBuilder> | null {
	const chapters = player.chapters ?? [];
	if (chapters.length === 0) return null;
	const currentIndex = currentChapterIndex(player);
	const { start, end } = chapterWindow(chapters.length, currentIndex);
	const options = chapters.slice(start, end).map((chapter, offset) => {
		const index = start + offset;
		return new StringSelectMenuOptionBuilder()
			.setLabel(truncateText(`${index + 1}. ${chapter.name || '이름 없는 챕터'}`, 100))
			.setDescription(`${formatTime(chapter.start / 1000)} ~ ${formatTime(chapter.end / 1000)}`)
			.setValue(chapterPickValue(index, chapter.start, player.chaptersTrackIdentifier));
	});
	const hidden = chapters.length - (end - start);
	const placeholder =
		currentIndex === null
			? `챕터로 이동 (${chapters.length}개)`
			: `현재 ${currentIndex + 1}/${chapters.length}: ${chapters[currentIndex]!.name}${hidden > 0 ? ` (근처 ${end - start}개만 보여요)` : ''}`;
	const menu = new StringSelectMenuBuilder()
		.setCustomId(controllerId.encode('chapterPick'))
		.setPlaceholder(truncateText(placeholder, 150))
		.addOptions(options);
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

interface ControllerViewProps {
	player: CustomPlayer;
	volume?: number;
	autoplay?: boolean;
	/** 음악 고정 채널의 패널이에요. 아니면 채팅 사이에 놓이니 작게 그려요. */
	pinned?: boolean;
	/** 고정 패널에서만 보여요. */
	lyric?: PanelLyricFrame | null;
	/** `/음악`이나 `/현재곡`으로 직접 불렀으면 한 곡뿐이어도 [더 보기]를 남겨요. */
	showMore?: boolean;
}

export function controllerView({ player, volume, autoplay = false, pinned = false, lyric = null, showMore = false }: ControllerViewProps) {
	const container = createContainer();
	const current = nowPlayingTrack(player);
	const queued = getUserQueuedTracks(player);
	const upNext = queued.filter((track) => requesterId(track) !== TTS_CLIP_REQUESTER_ID);
	const status = new TextDisplayBuilder().setContent(
		[
			playbackLine(player, current),
			...trackLines(current),
			progressLine(player, current, volume),
			upNext.length === 0 ? autoplayNextLine(player, current) : null,
			filterLine(player)
		]
			.filter(Boolean)
			.join('\n')
	);

	if (current?.info.artworkUrl) {
		container.addSectionComponents(
			new SectionBuilder().addTextDisplayComponents(status).setThumbnailAccessory(createThumbnail(current.info.artworkUrl))
		);
	} else {
		container.addTextDisplayComponents(status);
	}

	if (pinned && lyric) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lyricText(lyric)));

	if (upNext.length > 0) {
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(upNextText(upNext.slice(0, pinned ? UP_NEXT_LIMIT.pinned : UP_NEXT_LIMIT.normal)))
		);
	}

	if (pinned) {
		const chapterRow = chapterSelectRow(player);
		container.addActionRowComponents(
			withFixedIds(playbackRow(player), PINNED_ROW_IDS.playback),
			withFixedIds(soundRow(player, current, autoplay), PINNED_ROW_IDS.sound)
		);
		if (chapterRow) container.addActionRowComponents(withFixedIds(chapterRow, PINNED_ROW_IDS.chapter));
		container.addActionRowComponents(withFixedIds(playerMenuRow({ pinned, canShuffle: queued.length >= 2, autoplay }), PINNED_ROW_IDS.menu));
		container.addActionRowComponents(withFixedIds(pinnedQueueRow(player, queued.length), PINNED_ROW_IDS.queue));
	} else {
		container.addActionRowComponents(playbackRow(player));
		const buttons = compactButtons(player, queued.length, showMore);
		if (buttons.length > 0) container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
	}
	return container;
}

function withFixedIds<T extends ButtonBuilder | StringSelectMenuBuilder>(row: ActionRowBuilder<T>, base: number): ActionRowBuilder<T> {
	row.components.forEach((component, index) => component.setId(base + index + 1));
	return row.setId(base);
}

/** 남이 쓴 글이라 꾸밈 기호, 링크, 멘션을 글자 그대로 보여줘요. */
const lyricLine = (text: string, max: number) => escapeMarkdown(truncateText(text, max), { maskedLink: true }).replaceAll('<', '\\<');

function lyricText({ previous, current, translation, next }: PanelLyricFrame): string {
	return [
		`-# ${lyricLine(previous, LYRIC_MAX.other)}`,
		`**${emoji('music_notes')} ${lyricLine(current, LYRIC_MAX.current)}**`,
		translation === null ? null : `-# ${lyricLine(translation, LYRIC_MAX.other)}`,
		`-# ${lyricLine(next, LYRIC_MAX.other)}`
	]
		.filter((line) => line !== null)
		.join('\n');
}

const iconButton = (customId: string, icon: string) => new ButtonBuilder().setCustomId(customId).setEmoji(icon).setStyle(ButtonStyle.Secondary);

function playbackRow(player: CustomPlayer): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		iconButton(controllerId.encode('prev'), emoji('arrow_back')).setDisabled(player.queue.previous.length === 0),
		player.paused ? iconButton(controllerId.encode('resume'), emoji('play')) : iconButton(controllerId.encode('pause'), emoji('pause')),
		iconButton(controllerId.encode('next'), emoji('arrow_forward')).setDisabled(player.queue.tracks.length === 0),
		iconButton(controllerId.encode('stop'), emoji('stop')),
		iconButton(controllerId.encode('repeat', { mode: nextRepeatMode(player.repeatMode) }), repeatEmoji(player.repeatMode))
	);
}

function soundRow(player: CustomPlayer, current: Track | null, autoplay: boolean): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		iconButton(controllerId.encode('volume', { direction: 'down' }), emoji('volume_down')),
		iconButton(controllerId.encode('volume', { direction: 'up' }), emoji('volume_up')),
		iconButton(controllerId.encode('shuffle'), emoji('shuffle')).setDisabled(getUserQueuedTracks(player).length < 2),
		iconButton(controllerId.encode('autoplay'), autoplayEmoji(autoplay)),
		iconButton(controllerId.encode('favorite'), emoji('heart')).setDisabled(!current)
	);
}

const queueButton = (count: number) =>
	iconButton(controllerId.encode('queueView'), emoji('queue')).setLabel(count > 0 ? `대기열 ${count}곡` : '대기열');

/** 대시보드 버튼은 늘 떠 있는 고정 패널에만 하나 둬요. */
function pinnedQueueRow(player: CustomPlayer, count: number): ActionRowBuilder<ButtonBuilder> {
	const webPlayer = webPlayerButton(player.guildId, '대시보드')?.setEmoji(emoji('globe'));
	return new ActionRowBuilder<ButtonBuilder>().addComponents(webPlayer ? [queueButton(count), webPlayer] : [queueButton(count)]);
}

/** 셀렉트 메뉴는 버튼과 한 줄에 못 놓아서, 일반 패널의 챕터와 더 보기는 누르면 메뉴를 따로 여는 버튼이에요. */
function compactButtons(player: CustomPlayer, queuedCount: number, showMore = false): ButtonBuilder[] {
	const chapters = player.chapters?.length ?? 0;
	const index = currentChapterIndex(player);
	const chapterLabel = index === null ? `챕터 ${chapters}개` : `챕터 ${index + 1}/${chapters}`;
	return [
		queuedCount > 0 && queueButton(queuedCount),
		chapters > 0 && iconButton(controllerId.encode('chapterMenu'), emoji('chapter')).setLabel(chapterLabel),
		(queuedCount > 0 || showMore) && iconButton(controllerId.encode('more'), emoji('tools')).setLabel('더 보기')
	].filter((button) => button !== false);
}

function playbackLine(player: CustomPlayer, current: Track | null): string | null {
	// lavalink-client가 voiceChannelId를 비우는 순간에도 줄이 유지되도록 options.voiceChannelId를 대신 써요.
	const voiceChannelId = player.voiceChannelId ?? player.options?.voiceChannelId;
	if (!current || !voiceChannelId) return null;
	const status = current.info.isStream ? '실시간으로 재생 중' : player.paused ? '일시정지됨' : '재생 중';
	return `-# <#${voiceChannelId}>에서 ${status}`;
}

function upNextText(tracks: Track[]): string {
	const lines = tracks.map((track, index) => {
		const length = track.info.isStream ? '라이브' : formatTime((track.info.duration ?? 0) / 1000);
		return `-# ${index + 1}. ${truncateText(removeEmojis(track.info.title), NEXT_TITLE_MAX)} (${length})`;
	});
	return [`-# ${emoji('arrow_forward')} **다음 곡**`, ...lines].join('\n');
}

/** 대기열 목록이 없을 때 자동재생이 고른 다음 곡을 보여요. */
function autoplayNextLine(player: CustomPlayer, current: Track | null): string | null {
	const next = current && player.queue.tracks.find((track) => requesterId(track) !== TTS_CLIP_REQUESTER_ID);
	return next ? `-# ${emoji('arrow_forward')} ${truncateText(removeEmojis(next.info.title), NEXT_TITLE_MAX)}` : null;
}

function trackLines(track: Track | null): (string | null)[] {
	if (!track) return ['### 재생 중인 곡이 없어요'];
	const title = removeEmojis(track.info.title);
	const credits = [track.info.author && `${emoji('artist')} ${track.info.author}`, requesterLabel(track)].filter(Boolean);
	const linkable = track.info.uri && track.info.uri.length <= MAX_TRACK_URL_LENGTH;
	return [
		// 제목 문법(###)은 위에 여백이 생겨 윗줄과 벌어져서 굵은 글씨로 써요.
		`**${linkable ? `[${title}](${track.info.uri})` : title}**`,
		credits.length > 0 ? `-# ${credits.join(GAP)}` : null
	];
}

const requesterId = (track: { requester?: unknown }) => (track.requester as { id?: string } | undefined)?.id;

function requesterLabel(track: Track): string | null {
	const id = requesterId(track);
	if (id === RELATED_TRACK_REQUESTER_ID) return `${emoji('sparkle')} 추천 곡`;
	if (id === TTS_CLIP_REQUESTER_ID) return '채팅 TTS';
	return id ? `${emoji('user')} <@${id}>` : null;
}

function progressLine(player: CustomPlayer, track: Track | null, volume: number | undefined): string | null {
	if (!track) return null;
	const level = volume ?? player.volume ?? 0;
	const loudness = `${volumeToEmoji(level)}\u00a0${level}%`;
	if (track.info.isStream) return `-# ${emoji('radio_wave')} 라이브${GAP}${loudness}`;
	const position = player.position ?? 0;
	return `-# ${emojiProgressBar(position / (track.info.duration || 1))} (${formatTime(position / 1000)} / ${formatTime(track.info.duration / 1000)})${GAP}${loudness}`;
}

function filterLine(player: CustomPlayer): string | null {
	const filters = describeFilterState(player.filterState);
	return filters ? `-# ${emoji('spectrum')} ${filters}` : null;
}
