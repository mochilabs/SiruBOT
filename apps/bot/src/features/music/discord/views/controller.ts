import { createContainer, createSeparator, createThumbnail, emoji, emojiProgressBar, formatTime, removeEmojis, volumeToEmoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	channelLink,
	escapeMarkdown,
	SectionBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder,
	type ContainerBuilder
} from 'discord.js';
import { Track } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { describeFilterState } from './filter.ts';
import { nextRepeatMode, repeatEmoji } from './repeat.ts';
import { autoplayEmoji } from './related.ts';
import { playerMenuRow } from './playerMenu.ts';
import { splitNames } from '../../application/trackNames/index.ts';
import { controllerId } from '../customIds.ts';
import { RELATED_TRACK_REQUESTER_ID, TTS_CLIP_REQUESTER_ID } from '../../lavalink/requester.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import type { LyricSlot } from '../../lavalink/player/lyricCues.ts';
import { nowPlayingTrack } from '../../lavalink/player/nowPlaying.ts';
import { chapterPickValue, currentChapterIndex } from '../../lavalink/player/chapters.ts';
import { webPlayerButton } from '../../../../lib/dashboardLink.ts';
import { fitName, fitWidth, lineNumber, textWidth, truncateText } from '../../../../lib/text.ts';

const MAX_TRACK_URL_LENGTH = 70;

/** 한 줄에 놓인 항목은 다음 항목의 아이콘과 띄어쓰기로 나눠요. */
const GAP = '  ';

/** 휴대폰에서 제목은 두 줄, 나머지는 한 줄에 들어가는 폭이에요. nextToButton은 오른쪽에 대기열 버튼이 있을 때예요. */
const TEXT_WIDTH = { title: 46, artist: 24, source: 20, requester: 14, next: 30, nextToButton: 24 };

const UP_NEXT_LIMIT = { pinned: 5, normal: 3 };

const LYRIC_MAX = { current: 60, other: 40 };

/**
 * 버튼과 메뉴 줄마다 정해 둔 컴포넌트 ID예요. 비워 두면 디스코드가 앞에서부터 번호를 매겨서,
 * 가사 칸이 생길 때 아래 버튼과 메뉴의 번호가 모두 밀려요.
 */
const ROW_IDS = { playback: 100, sound: 110, chapter: 120, menu: 130, queue: 140 };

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

export interface PlaybackSource {
	requester: string | null;
	channel: { id: string; name: string } | null;
}

interface ControllerViewProps {
	player: CustomPlayer;
	volume?: number;
	autoplay?: boolean;
	/** 음악 고정 채널의 패널이에요. 아니면 채팅 사이에 놓이니 작게 그려요. */
	pinned?: boolean;
	/** 신청한 사람과 음성 채널의 이름이에요. 멘션은 색 상자가 제목보다 눈에 띄어서 쓰지 않고, 채널은 링크로 걸어요. */
	source?: PlaybackSource;
	/** 고정 패널과, 실시간 가사를 켠 일반 패널에서 보여요. */
	lyric?: LyricSlot | null;
}

export function controllerView({ player, volume, autoplay = false, pinned = false, source, lyric = null }: ControllerViewProps) {
	const container = createContainer();
	const current = nowPlayingTrack(player);
	const queued = getUserQueuedTracks(player);
	const upNext = queued.filter((track) => requesterId(track) !== TTS_CLIP_REQUESTER_ID);
	// 섹션에는 글 칸을 세 개까지만 넣을 수 있어요.
	const heading = [...trackLines(player, current), sourceLine(current, player.guildId, source)].filter((line) => line !== null).map(textDisplay);
	if (current?.info.artworkUrl) {
		container.addSectionComponents(
			new SectionBuilder().addTextDisplayComponents(...heading).setThumbnailAccessory(createThumbnail(current.info.artworkUrl))
		);
	} else {
		container.addTextDisplayComponents(...heading);
	}

	const progress = [progressLine(player, current, volume, pinned), filterLine(player)].filter(Boolean);
	if (progress.length > 0) container.addTextDisplayComponents(textDisplay(progress.join('\n')));

	if (lyric) {
		addGap(container);
		container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lyricText(lyric)));
	}

	if (upNext.length > 0) {
		addGap(container);
		if (pinned) {
			container.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(upNextText(upNext.slice(0, UP_NEXT_LIMIT.pinned).map(nextTrackWithLength)))
			);
		} else {
			container.addSectionComponents(
				new SectionBuilder()
					.addTextDisplayComponents(
						new TextDisplayBuilder().setContent(upNextText(upNext.slice(0, UP_NEXT_LIMIT.normal).map(nextTrackTitle)))
					)
					.setButtonAccessory(queueButton(`${queued.length}곡`).setId(ROW_IDS.queue + 1))
			);
		}
	}
	const nextRecommended = upNext.length === 0 ? nextRecommendedText(player) : null;
	if (nextRecommended) {
		addGap(container);
		container.addTextDisplayComponents(new TextDisplayBuilder().setContent(nextRecommended));
	}

	addGap(container);
	if (pinned) {
		const chapterRow = chapterSelectRow(player);
		container.addActionRowComponents(
			withFixedIds(playbackRow(player, repeatButton(player)), ROW_IDS.playback),
			withFixedIds(soundRow(player, current, autoplay), ROW_IDS.sound)
		);
		if (chapterRow) container.addActionRowComponents(withFixedIds(chapterRow, ROW_IDS.chapter));
		container.addActionRowComponents(withFixedIds(playerMenuRow(), ROW_IDS.menu));
		container.addActionRowComponents(withFixedIds(pinnedQueueRow(player, queued.length), ROW_IDS.queue));
	} else {
		container.addActionRowComponents(
			withFixedIds(playbackRow(player, iconButton(controllerId.encode('more'), emoji('tools'))), ROW_IDS.playback)
		);
		const chapters = chapterButton(player);
		if (chapters) container.addActionRowComponents(withFixedIds(new ActionRowBuilder<ButtonBuilder>().addComponents(chapters), ROW_IDS.chapter));
	}

	return container;
}

/** 칸 사이를 선 없이 띄워요. 선이 여러 개면 카드가 잘게 나뉘어 보여요. */
const addGap = (container: ContainerBuilder) => container.addSeparatorComponents(createSeparator().setDivider(false));

const textDisplay = (content: string) => new TextDisplayBuilder().setContent(content);

function withFixedIds<T extends ButtonBuilder | StringSelectMenuBuilder>(row: ActionRowBuilder<T>, base: number): ActionRowBuilder<T> {
	row.components.forEach((component, index) => component.setId(base + index + 1));
	return row.setId(base);
}

/** 남이 쓴 글이라 꾸밈 기호, 링크, 멘션을 글자 그대로 보여줘요. */
const plain = (text: string) => escapeMarkdown(text, { maskedLink: true }).replaceAll('<', '\\<');
/** 링크로 걸 이름이라, 링크를 끊는 대괄호도 글자로 둬요. */
const linkText = (text: string) => escapeMarkdown(text).replace(/[<[\]]/g, '\\$&');
const lyricLine = (text: string, max: number) => plain(truncateText(text, max));

const LYRIC_NOTICES = { searching: '실시간 가사를 찾고 있어요…', missing: '이 곡은 보여줄 실시간 가사가 없어요.' };

function lyricText(slot: LyricSlot): string {
	if (typeof slot === 'string') return `-# ${emoji('music_notes')} ${LYRIC_NOTICES[slot]}`;
	const { previous, current, translation, next } = slot;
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

const repeatButton = (player: CustomPlayer) =>
	iconButton(controllerId.encode('repeat', { mode: nextRepeatMode(player.repeatMode) }), repeatEmoji(player.repeatMode));

function playbackRow(player: CustomPlayer, last: ButtonBuilder): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		iconButton(controllerId.encode('prev'), emoji('arrow_back')).setDisabled(player.queue.previous.length === 0),
		player.paused ? iconButton(controllerId.encode('resume'), emoji('play')) : iconButton(controllerId.encode('pause'), emoji('pause')),
		iconButton(controllerId.encode('next'), emoji('arrow_forward')).setDisabled(player.queue.tracks.length === 0),
		iconButton(controllerId.encode('stop'), emoji('stop')),
		last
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

const queueButton = (label: string) => iconButton(controllerId.encode('queueView'), emoji('queue')).setLabel(label);

/** 대시보드 버튼은 늘 떠 있는 고정 패널에만 하나 둬요. */
function pinnedQueueRow(player: CustomPlayer, count: number): ActionRowBuilder<ButtonBuilder> {
	const webPlayer = webPlayerButton(player.guildId, '대시보드')?.setEmoji(emoji('globe'));
	const queue = queueButton(count > 0 ? `대기열 ${count}곡` : '대기열');
	return new ActionRowBuilder<ButtonBuilder>().addComponents(webPlayer ? [queue, webPlayer] : [queue]);
}

/** 셀렉트 메뉴는 자리를 많이 차지해서, 일반 패널의 챕터는 누르면 메뉴를 따로 여는 버튼이에요. */
function chapterButton(player: CustomPlayer): ButtonBuilder | null {
	const chapters = player.chapters?.length ?? 0;
	if (chapters === 0) return null;
	const index = currentChapterIndex(player);
	return iconButton(controllerId.encode('chapterMenu'), emoji('chapter')).setLabel(
		index === null ? `챕터 ${chapters}개` : `챕터 ${index + 1}/${chapters}`
	);
}

/** 누가 신청했거나 왜 나오는 곡인지, 어느 채널에서 나오는지예요. */
function sourceLine(current: Track | null, guildId: string, source: PlaybackSource | undefined): string | null {
	if (!current) return null;
	const requester = requesterLabel(current, source?.requester);
	// 앨범 그림 옆이라 좁아서, 신청한 사람을 쓰고 남은 폭만큼만 채널 이름을 써요.
	const channelWidth = TEXT_WIDTH.source - textWidth(requester?.name ?? '');
	const channel =
		source?.channel &&
		`${emoji('headphone')} [${linkText(fitWidth(source.channel.name, channelWidth))}](${channelLink(source.channel.id, guildId)})`;
	const parts = [requester && [requester.icon, plain(requester.name)].filter(Boolean).join(' '), channel].filter(Boolean);
	return parts.length > 0 ? `-# ${parts.join(GAP)}` : null;
}

function upNextText(tracks: string[]): string {
	return [`-# ${emoji('arrow_forward')} **다음 곡**`, ...tracks.map((track, index) => `-# ${lineNumber(index + 1)} ${track}`)].join('\n');
}

const nextTrackTitle = (track: Track) => fitWidth(shownTitle(track), TEXT_WIDTH.nextToButton);

function nextTrackWithLength(track: Track): string {
	const length = track.info.isStream ? '라이브' : formatTime((track.info.duration ?? 0) / 1000);
	return `${fitWidth(shownTitle(track), TEXT_WIDTH.next)} (${length})`;
}

/** 자동재생이 미리 골라 둔 곡이에요. 신청한 곡이 남아 있으면 그 곡들이 먼저라 보여주지 않아요. */
function nextRecommendedText(player: CustomPlayer): string | null {
	const next = player.queue.tracks.find((track) => requesterId(track) === RELATED_TRACK_REQUESTER_ID);
	return next ? `-# ${emoji('sparkle')} **다음 추천 곡**\n-# ${nextTrackWithLength(next as Track)}` : null;
}

function trackLines(player: CustomPlayer, track: Track | null): string[] {
	if (!track) return ['### 재생 중인 곡이 없어요'];
	// 음반 정보로 확인된 이름, 영상 제목에서 꺼낸 이름, 채널 이름 순서로 믿어요.
	const names = player.verifiedNames?.identifier === track.info.identifier ? player.verifiedNames : splitNames(track.info);
	const title = fitWidth(removeEmojis(names.title), TEXT_WIDTH.title);
	const artist = names.artist ? `-# ${emoji('artist')} ${plain(fitName(names.artist, TEXT_WIDTH.artist))}` : null;
	const linkable = track.info.uri && track.info.uri.length <= MAX_TRACK_URL_LENGTH;
	return [`### ${linkable ? `[${title}](${track.info.uri})` : title}`, artist].filter((line) => line !== null);
}

const shownTitle = (track: Track) => removeEmojis(splitNames(track.info).title);

const requesterId = (track: { requester?: unknown }) => (track.requester as { id?: string } | undefined)?.id;

function requesterLabel(track: Track, name: string | null | undefined): { icon: string | null; name: string } | null {
	const id = requesterId(track);
	if (id === RELATED_TRACK_REQUESTER_ID) return { icon: emoji('sparkle'), name: '추천 곡' };
	if (id === TTS_CLIP_REQUESTER_ID) return { icon: null, name: '채팅 TTS' };
	return name ? { icon: emoji('user'), name: fitName(name, TEXT_WIDTH.requester) } : null;
}

function progressLine(player: CustomPlayer, track: Track | null, volume: number | undefined, pinned: boolean): string | null {
	if (!track) return null;
	const level = volume ?? player.volume ?? 0;
	// 일반 패널에는 반복 버튼이 없어서, 켜져 있을 때만 그림으로 알려요.
	const repeat = !pinned && player.repeatMode !== 'off' ? `${GAP}${repeatEmoji(player.repeatMode)}` : '';
	const loudness = `${volumeToEmoji(level)}\u00a0${level}%${repeat}`;
	if (track.info.isStream) return `-# ${emoji('radio_wave')} 라이브${GAP}${loudness}`;
	const position = player.position ?? 0;
	return `-# ${formatTime(position / 1000)} ${emojiProgressBar(position / (track.info.duration || 1))} ${formatTime(track.info.duration / 1000)}${GAP}${loudness}`;
}

function filterLine(player: CustomPlayer): string | null {
	const filters = describeFilterState(player.filterState);
	return filters ? `-# ${emoji('spectrum')} ${filters}` : null;
}
