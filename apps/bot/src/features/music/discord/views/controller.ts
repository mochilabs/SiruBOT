import { addSeparator, createContainer, createThumbnail, emoji, emojiProgressBar, formatTime, removeEmojis, volumeToEmoji } from '@sirubot/utils';
import { isLongVideo, splitNames } from '@sirubot/utils/trackNames';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	channelLink,
	escapeMarkdown,
	MenuActionItemStyle,
	OverflowMenuBuilder,
	parseEmoji,
	SectionBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder,
	type APIMessageComponentEmoji,
	type ContainerBuilder
} from 'discord.js';
import { Track } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { describeFilterState } from './filter.ts';
import { nextRepeatMode, repeatEmoji } from './repeat.ts';
import { autoplayEmoji } from './related.ts';
import { playerMenuRow } from './playerMenu.ts';
import { controllerId } from '../customIds.ts';
import { queueSelectionValue, queueVersion } from '../utils/queueSelection.ts';
import { PANEL_QUEUE_PAGE_SIZE, panelQueuePages, upNextEntries, type QueuedEntry } from '../utils/panelQueue.ts';
import { RELATED_TRACK_REQUESTER_ID, TTS_CLIP_REQUESTER_ID } from '../../lavalink/requester.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import type { LyricSlot } from '../../lavalink/player/lyricCues.ts';
import { nowPlayingTrack } from '../../lavalink/player/nowPlaying.ts';
import { chapterPickValue, currentChapterIndex } from '../../lavalink/player/chapters.ts';
import { webPlayerUrl } from '../../../../lib/dashboardLink.ts';
import { formatDayHourMinute } from '../../../../lib/uptime.ts';
import { fitName, fitWidth, fitWithDots, lineNumber, textWidth, truncateText } from '../../../../lib/text.ts';

const MAX_TRACK_URL_LENGTH = 70;

/** 한 줄에 놓인 항목은 다음 항목의 아이콘과 띄어쓰기로 나눠요. */
const GAP = '  ';

/** 휴대폰에서 제목은 두 줄, 나머지는 한 줄에 들어가는 폭이에요. nextToButton은 오른쪽에 대기열 버튼이 있을 때예요. */
const TEXT_WIDTH = { title: 46, artist: 24, source: 20, requester: 14, next: 30, nextToButton: 24, chapter: 26, node: 10 };

/** 긴 영상은 나누지 않은 원래 제목이라, 무슨 영상인지 알아볼 만큼 넉넉히 보여줘요. */
const LONG_VIDEO_TITLE_WIDTH = 50;

const CARD_UP_NEXT_LIMIT = 3;

/**
 * 버튼과 메뉴 줄마다 정해 둔 컴포넌트 ID예요. 비워 두면 디스코드가 앞에서부터 번호를 매겨서,
 * 가사 칸이 생길 때 아래 버튼과 메뉴의 번호가 모두 밀려요.
 */
const ROW_IDS = { playback: 100, sound: 110, chapter: 120, menu: 130, queue: 140, queuePick: 150, bottom: 160 };

/** 디스코드 셀렉트 메뉴 옵션 상한 */
const CHAPTER_OPTION_LIMIT = 25;

/** 25개를 넘으면 현재 챕터가 가운데 오도록 25개만 잘라 보여줘요. 컨트롤러는 챕터가 바뀔 때 다시 그려져 창도 따라가요. */
export function chapterWindow(total: number, currentIndex: number | null): { start: number; end: number } {
	if (total <= CHAPTER_OPTION_LIMIT) return { start: 0, end: total };
	const center = currentIndex ?? 0;
	const start = Math.max(0, Math.min(center - Math.floor(CHAPTER_OPTION_LIMIT / 2), total - CHAPTER_OPTION_LIMIT));
	return { start, end: start + CHAPTER_OPTION_LIMIT };
}

const chapterSpan = ({ start, end }: CustomPlayer['chapters'][number]) => `${formatTime(start / 1000)} ~ ${formatTime(end / 1000)}`;

/** 메뉴의 안내 글은 넘치면 뒤가 잘려서, 이름을 줄여 시간이 보이게 해요. */
const currentChapterLabel = (chapter: CustomPlayer['chapters'][number]) =>
	`${fitWithDots(chapter.name || '이름 없는 챕터', TEXT_WIDTH.chapter)} (${chapterSpan(chapter)})`;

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
			.setDescription(chapterSpan(chapter))
			.setValue(chapterPickValue(index, chapter.start, player.chaptersTrackIdentifier));
	});
	const hidden = chapters.length - (end - start);
	const placeholder =
		currentIndex === null
			? `챕터로 이동 (${chapters.length}개)`
			: `▸ ${currentIndex + 1}/${chapters.length}: ${currentChapterLabel(chapters[currentIndex]!)}${hidden > 0 ? ` (근처 ${end - start}개만 보여요)` : ''}`;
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
	// 섹션에는 글 칸을 세 개까지만 넣을 수 있어요. 진행 시간까지 앨범 그림 옆에 둬야 그 사이가 벌어지지 않아요.
	const [title, ...credits] = [...trackLines(player, current), sourceLine(current, player.guildId, source)].filter((line) => line !== null);
	const progress = [progressLine(player, current, volume, pinned), filterLine(player)].filter((line) => line !== null);
	const heading = [title!, credits.join('\n'), progress.join('\n')].filter(Boolean).map(textDisplay);
	if (current?.info.artworkUrl) {
		container.addSectionComponents(
			new SectionBuilder().addTextDisplayComponents(...heading).setThumbnailAccessory(createThumbnail(current.info.artworkUrl))
		);
	} else {
		container.addTextDisplayComponents(...heading);
	}

	if (lyric) {
		addSeparator(container);
		container.addTextDisplayComponents(textDisplay(lyricText(lyric)));
	}

	if (pinned) addPinnedRows(container, player, current, autoplay);
	else addCardRows(container, player);
	return container;
}

/** 채팅 사이에 놓이는 카드라 다음 곡 몇 개와 버튼 한 줄만 보여줘요. */
function addCardRows(container: ContainerBuilder, player: CustomPlayer): void {
	const upNext = upNextEntries(player);
	if (upNext.length > 0) {
		addSeparator(container);
		container.addSectionComponents(upNextSection(upNextText(upNext, 0, CARD_UP_NEXT_LIMIT), upNext.length));
	} else {
		const recommended = nextRecommendedText(player);
		if (recommended) {
			addSeparator(container);
			container.addTextDisplayComponents(textDisplay(recommended));
		}
	}
	addSeparator(container);
	container.addActionRowComponents(withFixedIds(playbackRow(player, iconButton(controllerId.encode('more'), emoji('tools'))), ROW_IDS.playback));
	const chapterRow = chapterSelectRow(player);
	if (chapterRow) container.addActionRowComponents(withFixedIds(chapterRow, ROW_IDS.chapter));
}

/** 늘 떠 있는 패널이에요. 조작 버튼을 위에 두고, 아래에서 대기열을 쪽마다 넘기며 곡을 골라요. */
function addPinnedRows(container: ContainerBuilder, player: CustomPlayer, current: Track | null, autoplay: boolean): void {
	addSeparator(container);
	container.addActionRowComponents(
		withFixedIds(playbackRow(player, repeatButton(player)), ROW_IDS.playback),
		withFixedIds(soundRow(player, current, autoplay), ROW_IDS.sound)
	);
	const chapterRow = chapterSelectRow(player);
	if (chapterRow) container.addActionRowComponents(withFixedIds(chapterRow, ROW_IDS.chapter));

	const upNext = upNextEntries(player);
	const { page, pages } = panelQueuePages(player, upNext.length);
	const start = (page - 1) * PANEL_QUEUE_PAGE_SIZE;
	const shown = upNext.slice(start, start + PANEL_QUEUE_PAGE_SIZE);
	const list =
		shown.length > 0
			? upNextText(upNext, start, PANEL_QUEUE_PAGE_SIZE)
			: (nextRecommendedText(player, { nextToButton: true }) ?? `${upNextHeading()}\n-# 대기 중인 곡이 없어요`);
	addSeparator(container);
	container.addSectionComponents(upNextSection(list, upNext.length));
	container.addActionRowComponents(
		withFixedIds(playerMenuRow(), ROW_IDS.menu),
		withFixedIds(queuePickRow(player, shown, start), ROW_IDS.queuePick)
	);
	const bottom: Array<ButtonBuilder | OverflowMenuBuilder> =
		pages > 1 ? [...pagerButtons(page, pages), ...serverOverflow(player)] : serverButtons(player);
	if (bottom.length > 0) {
		container.addActionRowComponents(
			withFixedIds(new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(bottom), ROW_IDS.bottom)
		);
	}
}

const upNextSection = (text: string, count: number) =>
	new SectionBuilder().addTextDisplayComponents(textDisplay(text)).setButtonAccessory(
		iconButton(controllerId.encode('queueView'), emoji('queue'))
			.setLabel(count > 0 ? `${count}곡` : '대기열')
			.setId(ROW_IDS.queue)
	);

/** 고른 곡을 재생하거나 옮기거나 빼는, 나만 보이는 화면을 열어요. 비어 있어도 자리를 지켜서 아래 버튼이 움직이지 않아요. */
function queuePickRow(player: CustomPlayer, shown: readonly QueuedEntry[], start: number): ActionRowBuilder<StringSelectMenuBuilder> {
	const menu = new StringSelectMenuBuilder().setCustomId(controllerId.encode('queuePick'));
	if (shown.length === 0) {
		menu.setPlaceholder('대기열이 비어 있어요').setDisabled(true).addOptions({ label: '대기열이 비어 있어요', value: 'empty' });
	} else {
		const version = queueVersion(player);
		menu.setPlaceholder('대기열에서 곡 고르기').addOptions(
			shown.map(({ track, index }, offset) => ({
				label: truncateText(`${start + offset + 1}. ${shownTitle(track) || '제목 없음'}`, 100),
				description: truncateText([splitNames(track.info).artist, trackLength(track)].filter(Boolean).join(', '), 100),
				value: queueSelectionValue(player, index, version)
			}))
		);
	}
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

const textDisplay = (content: string) => new TextDisplayBuilder().setContent(content);

function withFixedIds<T extends ButtonBuilder | StringSelectMenuBuilder | OverflowMenuBuilder>(
	row: ActionRowBuilder<T>,
	base: number
): ActionRowBuilder<T> {
	row.components.forEach((component, index) => component.setId(base + index + 1));
	return row.setId(base);
}

/** 남이 쓴 글이라 꾸밈 기호, 링크, 멘션을 글자 그대로 보여줘요. */
const plain = (text: string) => escapeMarkdown(text, { maskedLink: true }).replaceAll('<', '\\<');
/** 링크로 걸 이름이라, 링크를 끊는 대괄호도 글자로 둬요. */
const linkText = (text: string) => escapeMarkdown(text).replace(/[<[\]]/g, '\\$&');
const LYRIC_NOTICES = {
	searching: { icon: 'loading', text: '실시간 가사를 찾고 있어요' },
	missing: { icon: 'music_notes', text: '이 곡은 보여줄 실시간 가사가 없어요' }
} as const;

function lyricText(slot: LyricSlot): string {
	if (typeof slot === 'string') return `-# ${emoji(LYRIC_NOTICES[slot].icon)} ${LYRIC_NOTICES[slot].text}`;
	const { previous, current, translation, next } = slot;
	const small = (lines: readonly string[]) => lines.map((line) => `-# ${plain(line)}`);
	return [
		...small(previous),
		...(current.length === 0 ? [`${emoji('music_notes')} ${emoji('loading')}`] : []),
		...current.map((line, index) => `**${emoji(index === 0 ? 'music_notes' : 'pad')} ${plain(line)}**`),
		...small(translation ?? []),
		...small(next)
	].join('\n');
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

function pagerButtons(page: number, pages: number): ButtonBuilder[] {
	const turn = (target: number, icon: string) =>
		iconButton(controllerId.encode('queuePage', { page: target }), icon).setDisabled(target < 1 || target > pages);
	const position = new ButtonBuilder()
		.setCustomId(controllerId.encode('queuePageOpen'))
		.setLabel(`${page}/${pages}`)
		.setStyle(ButtonStyle.Secondary);
	return [turn(page - 1, emoji('page_prev')), position, turn(page + 1, emoji('page_next'))];
}

/** 누르면 상태와 그래프를 보여주는 음성 서버 버튼과 대시보드 링크예요. */
function serverButtons(player: CustomPlayer): ButtonBuilder[] {
	const webPlayer = webPlayerUrl(player.guildId);
	const nodeId = player.node?.id;
	const buttons: ButtonBuilder[] = [];
	if (nodeId) buttons.push(iconButton(controllerId.encode('voiceServer'), emoji('radio_wave')).setLabel(fitWidth(nodeId, TEXT_WIDTH.node)));
	if (webPlayer) {
		buttons.push(new ButtonBuilder().setURL(webPlayer).setLabel('대시보드').setEmoji(emoji('globe')).setStyle(ButtonStyle.Link));
	}
	return buttons;
}

function toApiEmoji(icon: string): APIMessageComponentEmoji | undefined {
	if (/^\d{17,19}$/.test(icon)) return { id: icon };
	const parsed = parseEmoji(icon);
	if (!parsed) return undefined;
	return {
		...(parsed.id ? { id: parsed.id } : {}),
		...(parsed.name ? { name: parsed.name } : {}),
		...(parsed.animated ? { animated: true } : {})
	};
}

/** 큐 페이지 버튼이 함께 놓일 때는 서버·대시보드를 더보기(•••) 메뉴 하나로 접어요. */
function serverOverflow(player: CustomPlayer): OverflowMenuBuilder[] {
	const webPlayer = webPlayerUrl(player.guildId);
	const nodeId = player.node?.id;
	if (!nodeId && !webPlayer) return [];
	return [
		new OverflowMenuBuilder().addGroups((group) => {
			if (nodeId) {
				group.addComponents((item) => {
					item.setStyle(MenuActionItemStyle.Default)
						.setCustomId(controllerId.encode('voiceServer'))
						.setLabel(`음성 서버 (${fitWidth(nodeId, TEXT_WIDTH.node)})`);
					const icon = toApiEmoji(emoji('radio_wave'));
					if (icon) item.setEmoji(icon);
					return item;
				});
			}
			if (webPlayer) {
				group.addComponents((item) => {
					item.setStyle(MenuActionItemStyle.Link).setURL(webPlayer).setLabel('대시보드');
					const icon = toApiEmoji(emoji('globe'));
					if (icon) item.setEmoji(icon);
					return item;
				});
			}
			return group;
		})
	];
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

const upNextHeading = () => `-# ${emoji('up_next')} **다음 곡**`;

/** 대기열에 남은 곡을 모두 더한 시간이에요. 끝이 없는 라이브는 세지 않아요. */
function queuedTime(upNext: readonly QueuedEntry[]): string {
	const total = upNext.reduce((sum, { track }) => sum + (track.info.isStream ? 0 : (track.info.duration ?? 0)), 0);
	// 영상을 아직 안 찾은 차트 곡은 길이를 몰라요.
	const atLeast = upNext.some(({ track }) => track.info.duration === undefined) ? ' 이상' : '';
	return total > 0 ? ` (${formatDayHourMinute(total / 1000)}${atLeast} 남음)` : '';
}

function upNextText(upNext: readonly QueuedEntry[], start: number, limit: number): string {
	const lines = upNext
		.slice(start, start + limit)
		.map(({ track }, index) => `-# ${lineNumber(start + index + 1)} ${fittedTitle(track, TEXT_WIDTH.nextToButton)}`);
	return [`${upNextHeading()}${queuedTime(upNext)}`, ...lines].join('\n');
}

const trackLength = (track: Track) =>
	track.info.isStream ? '라이브' : track.info.duration === undefined ? '' : formatTime(track.info.duration / 1000);

/** 자동재생이 미리 골라 둔 곡이에요. 신청한 곡이 남아 있으면 그 곡들이 먼저라 보여주지 않아요. */
function nextRecommendedText(player: CustomPlayer, { nextToButton = false } = {}): string | null {
	const next = player.queue.tracks.find((track) => requesterId(track) === RELATED_TRACK_REQUESTER_ID) as Track | undefined;
	if (!next) return null;
	const name = nextToButton ? fittedTitle(next, TEXT_WIDTH.nextToButton) : `${fittedTitle(next, TEXT_WIDTH.next)} (${trackLength(next)})`;
	return `-# ${emoji('sparkle')} **다음 추천 곡**${GAP}${name}`;
}

function trackLines(player: CustomPlayer, track: Track | null): string[] {
	if (!track) return ['### 재생 중인 곡이 없어요'];
	// 음반 정보로 확인된 이름, 영상 제목에서 꺼낸 이름, 채널 이름 순서로 믿어요.
	const names = player.verifiedNames?.identifier === track.info.identifier ? player.verifiedNames : splitNames(track.info);
	const title = fittedTitle(track, TEXT_WIDTH.title, names.title);
	const artist = names.artist ? `-# ${emoji('artist')} ${plain(fitName(names.artist, TEXT_WIDTH.artist))}` : null;
	const linkable = track.info.uri && track.info.uri.length <= MAX_TRACK_URL_LENGTH;
	return [`### ${linkable ? `[${title}](${track.info.uri})` : title}`, artist].filter((line) => line !== null);
}

const shownTitle = (track: Track) => removeEmojis(splitNames(track.info).title);
const fittedTitle = (track: Track, maxWidth: number, title = splitNames(track.info).title) =>
	isLongVideo(track.info) ? fitWithDots(removeEmojis(title), LONG_VIDEO_TITLE_WIDTH) : fitWidth(removeEmojis(title), maxWidth);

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
	return filters && `-# ${filters}`;
}
