import { createContainer, createThumbnail, emoji, emojiProgressBar, formatTime, removeEmojis, volumeToEmoji } from '@sirubot/utils';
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
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { describeFilterState } from './filter.ts';
import { nextRepeatMode, repeatEmoji } from './repeat.ts';
import { playerMenuRow } from './playerMenu.ts';
import { controllerId } from '../customIds.ts';
import { RELATED_TRACK_REQUESTER_ID, TTS_CLIP_REQUESTER_ID } from '../../lavalink/requester.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { nowPlayingTrack } from '../../lavalink/player/nowPlaying.ts';
import { chapterPickValue, currentChapter, currentChapterIndex } from '../../lavalink/player/chapters.ts';
import { webPlayerButton } from '../../../../lib/dashboardLink.ts';
import { truncateText } from '../../../../lib/text.ts';

const MAX_TRACK_URL_LENGTH = 70;

/** 한 줄에 놓인 항목은 다음 항목의 아이콘과 띄어쓰기로 나눠요. */
const GAP = '  ';

const NEXT_TITLE_MAX = 24;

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
	const status = new TextDisplayBuilder().setContent(
		[
			playbackLine(player, current),
			...trackLines(player, current),
			progressLine(player, current, volume),
			peopleLine(player, current),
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

	container.addActionRowComponents(playbackRow(player), soundRow(player, current, autoplay));
	const chapterRow = chapterSelectRow(player);
	if (chapterRow) container.addActionRowComponents(chapterRow);
	container.addActionRowComponents(playerMenuRow());
	container.addActionRowComponents(queueRow(player));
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

/** 자동재생은 글로 적지 않고, 켜져 있으면 버튼 색으로 알려요. */
function soundRow(player: CustomPlayer, current: Track | null, autoplay: boolean): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		iconButton(controllerId.encode('volume', { direction: 'down' }), emoji('volume_down')),
		iconButton(controllerId.encode('volume', { direction: 'up' }), emoji('volume_up')),
		iconButton(controllerId.encode('shuffle'), emoji('shuffle')).setDisabled(getUserQueuedTracks(player).length < 2),
		iconButton(controllerId.encode('autoplay'), emoji('sparkle')).setStyle(autoplay ? ButtonStyle.Primary : ButtonStyle.Secondary),
		iconButton(controllerId.encode('favorite'), emoji('heart')).setDisabled(!current)
	);
}

function queueRow(player: CustomPlayer): ActionRowBuilder<ButtonBuilder> {
	const count = getUserQueuedTracks(player).length;
	const queue = iconButton(controllerId.encode('queueView'), emoji('scroll')).setLabel(count > 0 ? `대기열 ${count}곡` : '대기열');
	const webPlayer = webPlayerButton(player.guildId, '대시보드')?.setEmoji(emoji('globe'));
	return new ActionRowBuilder<ButtonBuilder>().addComponents(webPlayer ? [queue, webPlayer] : [queue]);
}

function playbackLine(player: CustomPlayer, current: Track | null): string | null {
	// lavalink-client가 voiceChannelId를 비우는 순간에도 줄이 유지되도록 options.voiceChannelId를 대신 써요.
	const voiceChannelId = player.voiceChannelId ?? player.options?.voiceChannelId;
	if (!current || !voiceChannelId) return null;
	const status = current.info.isStream ? '실시간으로 재생 중' : player.paused ? '일시정지됨' : '재생 중';
	return `-# <#${voiceChannelId}>에서 ${status}`;
}

/** 신청한 사람과 다음 곡 줄이에요. */
function peopleLine(player: CustomPlayer, current: Track | null): string | null {
	if (!current) return null;
	const next = player.queue.tracks.find((track) => requesterId(track) !== TTS_CLIP_REQUESTER_ID);
	const parts = [
		requesterLabel(current),
		next && `${emoji('arrow_forward')} ${truncateText(removeEmojis(next.info.title), NEXT_TITLE_MAX)}`
	].filter(Boolean);
	return parts.length > 0 ? `-# ${parts.join(GAP)}` : null;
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
	return `-# ${emoji('chapter')} ${chapter.name} (${start}~${end})`;
}

function trackLines(player: Player, track: Track | null): (string | null)[] {
	if (!track) return ['### 재생 중인 곡이 없어요'];
	const title = removeEmojis(track.info.title);
	const linkable = track.info.uri && track.info.uri.length <= MAX_TRACK_URL_LENGTH;
	return [
		// 제목 문법(###)은 위에 여백이 생겨 윗줄과 벌어져서 굵은 글씨로 써요.
		`**${linkable ? `[${title}](${track.info.uri})` : title}**`,
		track.info.author ? `-# ${emoji('artist')} ${track.info.author}` : null,
		buildEpisodeLine(player)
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
	const loudness = `${volumeToEmoji(level)} ${level}%`;
	if (track.info.isStream) return `-# ${emoji('radio_wave')} 라이브${GAP}${loudness}`;
	const position = player.position ?? 0;
	return `-# ${emojiProgressBar(position / (track.info.duration || 1))} (${formatTime(position / 1000)} / ${formatTime(track.info.duration / 1000)})${GAP}${loudness}`;
}

function filterLine(player: CustomPlayer): string | null {
	const filters = describeFilterState(player.filterState);
	return filters ? `-# ${emoji('spectrum')} ${filters}` : null;
}
