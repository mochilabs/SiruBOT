import { addSeparator, emoji, createContainer, createThumbnail, formatTimeToKorean, formatTrack } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ContainerBuilder,
	SectionBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	escapeMarkdown
} from 'discord.js';
import { Player, PlaylistInfo, Track, UnresolvedTrack } from 'lavalink-client';
import { textWidth, truncateText } from '../../../../lib/text.ts';
import { trackListText, trackOptions } from './search.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { addedTrackId, playlistAddId } from '../customIds.ts';

type playViewProps = {
	track: Track;
	queued: boolean;
	position?: number;
	waitMs?: number | null;
	/** 대시보드 웹 플레이어에서 들어온 요청이면 푸터로 표시해요 */
	fromDashboard?: DashboardSource;
};

/** 대시보드 요청 표시용. url이 있으면 푸터의 "대시보드"를 그 서버 페이지 링크로 걸어요. */
export type DashboardSource = { url: string | null };

export function dashboardFooter({ url }: DashboardSource): string {
	return `-# ${emoji('dashboard')} ${url ? `[대시보드](${url})` : '대시보드'}에서 요청했어요`;
}

export function addTextWithThumbnail(container: ContainerBuilder, textContent: string, thumbnailUrl: string | null): void {
	const textDisplay = new TextDisplayBuilder().setContent(textContent);

	if (thumbnailUrl) {
		const section = new SectionBuilder()
			.addTextDisplayComponents(textDisplay)
			.setThumbnailAccessory(createThumbnail(thumbnailUrl).setDescription('앨범 커버'));
		container.addSectionComponents(section);
	} else {
		container.addTextDisplayComponents(textDisplay);
	}
}

function requesterLabel(track: Track): string {
	const id = (track.requester as { id?: unknown } | null | undefined)?.id;
	return typeof id === 'string' && id ? `  ${emoji('user')} <@${id}>` : '';
}

/** 가수와 대기열 순서를 합쳐 이보다 짧으면 한 줄에 써요. 휴대폰에서는 넘쳐도 두 줄이라 지금과 같아요. */
const FOOTER_LINE_WIDTH = 44;

export function trackAdded({ track, queued, position, waitMs, fromDashboard }: playViewProps) {
	const container = createContainer();

	const firstContent = queued ? `${emoji('music_note')} 노래를 대기열에 추가했어요.` : `${emoji('music_notes')} 노래를 곧 재생할게요!`;

	const trackText = formatTrack(track, {
		showLength: true,
		withMarkdownURL: true
	});
	const footer = [`-# ${emoji('artist')} ${track.info.author}${fromDashboard ? requesterLabel(track) : ''}`];
	if (queued) {
		const wait = typeof waitMs === 'number' ? `, 약 ${formatTimeToKorean(waitMs / 1000)} 뒤 재생` : '';
		const place = `대기열 ${position}번째${wait}`;
		const oneLine = !fromDashboard && textWidth(`${track.info.author}${place}`) <= FOOTER_LINE_WIDTH;
		if (oneLine) footer[0] += `  ${emoji('hourglass')} ${place}`;
		else footer.push(`-# ${emoji('hourglass')} ${place}`);
	}
	if (fromDashboard) footer.push(dashboardFooter(fromDashboard));

	const content = `${firstContent}\n### ${trackText}\n${footer.join('\n')}`;
	addTextWithThumbnail(container, content, track?.info.artworkUrl);

	return container;
}

export function trackAddedProps(player: Player, track: Track): playViewProps {
	const userTracks = getUserQueuedTracks(player);
	const index = userTracks.indexOf(track);
	const position = index >= 0 ? index + 1 : userTracks.length;
	return {
		track,
		queued: player.queue.current !== null && player.queue.current !== track && userTracks.length > 0,
		position,
		waitMs: estimateWaitMs(player, userTracks.slice(0, position - 1))
	};
}

function estimateWaitMs(player: Player, ahead: Track[]): number | null {
	const current = player.queue.current;
	if (!current || [current, ...ahead].some((t) => t.info.isStream || t.info.duration === undefined)) return null;
	const currentLeft = Math.max(0, (current.info.duration ?? 0) - Math.min(player.position ?? 0, current.info.duration ?? 0));
	return ahead.reduce((acc, t) => acc + (t.info.duration ?? 0), currentLeft);
}

type playStartedViewProps = {
	track: Track;
	userId: string;
	fromDashboard?: DashboardSource;
};

export function playStarted({ track, userId, fromDashboard }: playStartedViewProps) {
	const container = createContainer();

	const trackText = formatTrack(track, {
		showLength: true,
		withMarkdownURL: true
	});

	const content = `${emoji('music_note')} <@${userId}>님이 재생을 시작했어요!\n### ${trackText}\n-# ${emoji('artist')} ${track.info.author}${fromDashboard ? `\n${dashboardFooter(fromDashboard)}` : ''}`;
	addTextWithThumbnail(container, content, track?.info.artworkUrl);

	return container;
}

type playlistQueuedViewProps = {
	playlist: PlaylistInfo;
	tracks: Track[];
};

function addPlaylistPreviewSection({ playlist, tracks, containerComponent }: playlistQueuedViewProps & { containerComponent: ContainerBuilder }) {
	if (tracks.length <= 1) return containerComponent;

	addSeparator(containerComponent);

	const previewTracks = tracks
		.slice(0, 5)
		.map((track: Track, idx: number) => `\`\`#${idx + 1}\`\` - ${formatTrack(track, { showLength: true, withMarkdownURL: true })}`)
		.join('\n');

	const moreText = tracks.length > 5 ? `이후 ${tracks.length - 5}곡` : '';
	const queueText = `-# ${emoji('music_note')} 추가된 곡 미리보기\n${previewTracks}\n-# ${moreText}`;

	const thumbnailUrl = playlist.thumbnail || tracks[0].info.artworkUrl;
	addTextWithThumbnail(containerComponent, queueText, thumbnailUrl);

	return containerComponent;
}

export function playlistQueued({ playlist, tracks }: playlistQueuedViewProps) {
	const container = createContainer();

	const playlistDuration = formatTimeToKorean(tracks.reduce((acc, track) => acc + (track.info.duration ?? 0), 0) / 1000);

	const content = `### ${emoji('clipboard')} 플레이리스트의 노래 ${tracks.length}곡을 추가했어요.
-# **${playlist.name || '플레이리스트'}** (${playlistDuration})`;

	container.addTextDisplayComponents(new TextDisplayBuilder().setContent(content));

	return addPlaylistPreviewSection({
		playlist,
		tracks,
		containerComponent: container
	});
}

type askPlaylistAddViewProps = {
	playlist: PlaylistInfo;
	selectedTrack: Track;
	remainTracks: Track[];
	player: Player;
};

export function askPlaylistAdd({ playlist, selectedTrack, remainTracks, player }: askPlaylistAddViewProps) {
	const container = trackAdded(trackAddedProps(player, selectedTrack));

	container.addTextDisplayComponents((text) => text.setContent(`**${playlist.name || '플레이리스트'}**에 ${remainTracks.length}곡이 더 있어요.`));
	return container.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setLabel(`나머지 ${remainTracks.length}곡 추가`)
				.setStyle(ButtonStyle.Primary)
				.setCustomId(playlistAddId.encode('addRemaining')),
			new ButtonBuilder().setLabel('현재 곡만 재생').setStyle(ButtonStyle.Secondary).setCustomId(playlistAddId.encode('skipRemaining'))
		)
	);
}

export interface AddedTrackActions {
	canChange: boolean;
	canPlayNext?: boolean;
	canCancel: boolean;
}

export function addedTrackCard(props: playViewProps, { canChange, canPlayNext, canCancel }: AddedTrackActions) {
	const button = (action: 'change' | 'next' | 'favorite' | 'cancel') =>
		new ButtonBuilder().setCustomId(addedTrackId.encode(action)).setStyle(ButtonStyle.Secondary);
	const buttons = [
		canChange ? button('change').setLabel('다른 곡 고르기') : null,
		canPlayNext ? button('next').setLabel('다음에 재생') : null,
		canCancel ? button('cancel').setLabel('추가 취소') : null,
		button('favorite').setEmoji(emoji('heart'))
	].filter((item) => item !== null);
	return trackAdded(props).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
}

export const SEARCH_PLATFORMS = [
	{ value: 'ytsearch', label: '유튜브' },
	{ value: 'scsearch', label: '사운드클라우드' },
	{ value: 'spsearch', label: '스포티파이' }
] as const;

export type PlaySearchPlatform = (typeof SEARCH_PLATFORMS)[number]['value'];

export const isPlaySearchPlatform = (value: string | null | undefined): value is PlaySearchPlatform =>
	SEARCH_PLATFORMS.some((platform) => platform.value === value);

export function trackChoicesView(options: { query: string; tracks: readonly (Track | UnresolvedTrack)[]; platform: PlaySearchPlatform }) {
	const { query, tracks, platform } = options;
	const title = `${emoji('mag')} **${escapeMarkdown(truncateText(query, 100))}** 검색 결과`;
	const container = createContainer().addTextDisplayComponents((text) =>
		text.setContent(
			tracks.length > 0 ? `${title}예요. 고르면 방금 넣은 곡과 바꿔요.\n${trackListText(tracks)}` : `${title}가 없어요. 다른 곳에서 찾아보세요.`
		)
	);
	if (tracks.length > 0) {
		container.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(addedTrackId.encode('pick'))
					.setPlaceholder('바꿀 곡을 골라요')
					.addOptions(trackOptions(tracks))
			)
		);
	}
	return container.addActionRowComponents(
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(addedTrackId.encode('platform'))
				.setPlaceholder('찾는 곳을 골라요')
				.addOptions(SEARCH_PLATFORMS.map(({ value, label }) => ({ value, label, default: value === platform })))
		)
	);
}
