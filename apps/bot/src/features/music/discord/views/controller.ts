import {
	createContainer,
	createThumbnail,
	emoji,
	emojiProgressBar,
	formatTime,
	formatTimeToKorean,
	removeEmojis,
	volumeToEmoji
} from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	SectionBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder
} from 'discord.js';
import { Player, Track } from 'lavalink-client';
import { getUserQueuedTracks, remainingUntilQueueEnd } from '../../lavalink/autoPlayRelated.ts';
import { describeFilterState } from './filter.ts';
import { nextRepeatMode, repeatEmoji } from './repeat.ts';
import { playerMenuRow } from './playerMenu.ts';
import { controllerId } from '../customIds.ts';
import { RELATED_TRACK_REQUESTER_ID, TTS_CLIP_REQUESTER_ID } from '../../lavalink/requester.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { nowPlayingTrack } from '../../lavalink/player/nowPlaying.ts';
import { chapterPickValue, currentChapter, currentChapterIndex } from '../../lavalink/player/chapters.ts';
import { truncateText } from '../../../../lib/text.ts';

const MAX_TRACK_URL_LENGTH = 70;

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
function chapterSelectRow(player: CustomPlayer): ActionRowBuilder<StringSelectMenuBuilder> | null {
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
			: `현재 ${currentIndex + 1}/${chapters.length}: ${chapters[currentIndex]!.name}${hidden > 0 ? ` · 근처 ${end - start}개만 보여요` : ''}`;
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
}

export function controllerView({ player, volume, autoplay = false }: ControllerViewProps) {
	const container = createContainer();
	const current = nowPlayingTrack(player);
	const titleText = new TextDisplayBuilder().setContent([playbackLine(player, current), ...trackLines(player, current)].filter(Boolean).join('\n'));

	if (current?.info.artworkUrl) {
		container.addSectionComponents(
			new SectionBuilder().addTextDisplayComponents(titleText).setThumbnailAccessory(createThumbnail(current.info.artworkUrl))
		);
	} else {
		container.addTextDisplayComponents(titleText);
	}
	container.addTextDisplayComponents(
		new TextDisplayBuilder().setContent([progressLine(player, current), ...stateLines(player, volume, autoplay)].filter(Boolean).join('\n'))
	);

	container.addActionRowComponents(playbackRow(player), soundRow(player, current));
	const chapterRow = chapterSelectRow(player);
	if (chapterRow) container.addActionRowComponents(chapterRow);
	container.addActionRowComponents(playerMenuRow());
	container.addActionRowComponents(queueRow());
	return container;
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

function soundRow(player: CustomPlayer, current: Track | null): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		iconButton(controllerId.encode('volume', { direction: 'down' }), emoji('volume_down')),
		iconButton(controllerId.encode('volume', { direction: 'up' }), emoji('volume_up')),
		iconButton(controllerId.encode('shuffle'), emoji('shuffle')).setDisabled(getUserQueuedTracks(player).length < 2),
		iconButton(controllerId.encode('autoplay'), emoji('sparkle')),
		iconButton(controllerId.encode('favorite'), emoji('heart')).setDisabled(!current)
	);
}

function queueRow(): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(iconButton(controllerId.encode('queueView'), emoji('scroll')).setLabel('대기열'));
}

function playbackLine(player: CustomPlayer, current: Track | null): string | null {
	// lavalink-client가 voiceChannelId를 비우는 순간에도 줄이 유지되도록 options.voiceChannelId를 대신 써요.
	const voiceChannelId = player.voiceChannelId ?? player.options?.voiceChannelId;
	if (!current || !voiceChannelId) return null;
	const status = current.info.isStream ? '실시간으로 재생 중' : player.paused ? '일시정지됨' : '재생 중';
	return `-# <#${voiceChannelId}>에서 ${status}`;
}

/**
 * 현재 위치 기준 재생 중인 챕터 한 줄을 만든다. 챕터가 없으면 null.
 * 구간은 챕터의 시작~끝 시각만 보여준다 — 시작~끝이면 길이도 계산되므로 별도 표기는 생략한다.
 */
function buildEpisodeLine(player: Player): string | null {
	const chapter = currentChapter(player as CustomPlayer);
	if (!chapter) return null;

	const start = formatTime(chapter.start / 1000);
	const end = formatTime(chapter.end / 1000);
	return `-# ${emoji('chapter_l')} ${chapter.name} (${start}~${end})`;
}

function trackLines(player: Player, track: Track | null): (string | null)[] {
	if (!track) return ['### 재생 중인 곡이 없어요'];
	const title = removeEmojis(track.info.title);
	const linkable = track.info.uri && track.info.uri.length <= MAX_TRACK_URL_LENGTH;
	return [
		`### ${linkable ? `[${title}](${track.info.uri})` : title}`,
		[track.info.author, requesterLabel(track)].filter(Boolean).join(' · '),
		buildEpisodeLine(player)
	];
}

function requesterLabel(track: Track): string | null {
	const id = (track.requester as { id?: string } | undefined)?.id;
	if (id === RELATED_TRACK_REQUESTER_ID) return `${emoji('sparkle')} 추천 곡`;
	if (id === TTS_CLIP_REQUESTER_ID) return '채팅 TTS';
	return id ? `신청 <@${id}>` : null;
}

function progressLine(player: Player, track: Track | null): string | null {
	if (!track) return null;
	if (track.info.isStream) return `-# ${emoji('radio_wave')} 라이브`;
	const position = player.position ?? 0;
	return `-# ${emojiProgressBar(position / (track.info.duration || 1))} (${formatTime(position / 1000)} / ${formatTime(track.info.duration / 1000)})`;
}

const REPEAT_STATUS = { off: '반복 꺼짐', track: '한 곡 반복', queue: '전체 반복' } as const;

function stateLines(player: CustomPlayer, volume: number | undefined, autoplay: boolean): string[] {
	const queued = getUserQueuedTracks(player);
	const queueText =
		queued.length > 0
			? `대기열 ${queued.length}곡 (${formatTimeToKorean(remainingUntilQueueEnd(player, queued) / 1000)} 남음)`
			: '대기열 비어 있음';
	const level = volume ?? player.volume ?? 0;
	const repeatMode = player.repeatMode ?? 'off';
	const sound = [
		`${volumeToEmoji(level)} ${level}%`,
		`${emoji('sparkle')} 자동재생 ${autoplay ? '켜짐' : '꺼짐'}`,
		describeFilterState(player.filterState)
	];
	return [
		`-# ${emoji('scroll')} ${queueText} · ${repeatEmoji(repeatMode)} ${REPEAT_STATUS[repeatMode]}`,
		`-# ${sound.filter(Boolean).join(' · ')}`
	];
}
