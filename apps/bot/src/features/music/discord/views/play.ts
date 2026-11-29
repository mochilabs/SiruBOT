import { addSeparator, emoji, createContainer, createThumbnail, formatTimeToKorean, formatTrack } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SectionBuilder, TextDisplayBuilder } from 'discord.js';
import { Player, PlaylistInfo, Track } from 'lavalink-client';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { playlistAddId } from '../customIds.ts';
import { RELATED_TRACK_REQUESTER_ID, TTS_CLIP_REQUESTER_ID } from '../../lavalink/requester.ts';

type playViewProps = {
	track: Track;
	queued: boolean;
	position?: number;
	/** Estimated time until this track starts; null when a stream makes it unknowable. */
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
		const section = new SectionBuilder().addTextDisplayComponents(textDisplay).setThumbnailAccessory(createThumbnail(thumbnailUrl));
		container.addSectionComponents(section);
	} else {
		container.addTextDisplayComponents(textDisplay);
	}
}

export function trackAdded({ track, queued, position, waitMs, fromDashboard }: playViewProps) {
	const container = createContainer();

	const firstContent = queued ? `${emoji('music_note')} 노래를 대기열에 추가했어요.` : `${emoji('music_notes')} 노래를 곧 재생할게요!`;

	const trackText = formatTrack(track, {
		showLength: true,
		withMarkdownURL: true
	});
	const requesterId = track.requester && typeof track.requester === 'object' ? (track.requester as Record<string, unknown>).id : undefined;
	const requesterLabel =
		requesterId === RELATED_TRACK_REQUESTER_ID
			? `${emoji('sparkle')} 추천 곡`
			: requesterId === TTS_CLIP_REQUESTER_ID
				? '채팅 TTS'
				: typeof requesterId === 'string' && requesterId
					? `${emoji('user')} <@${requesterId}>`
					: null;
	const footer = [`-# ${emoji('artist')} ${track.info.author}${requesterLabel ? ` · ${requesterLabel}` : ''}`];
	if (queued) {
		const wait = typeof waitMs === 'number' ? ` · 약 ${formatTimeToKorean(waitMs / 1000)} 뒤 재생` : '';
		footer.push(`-# ${emoji('hourglass')} 대기열 ${position}번째${wait}`);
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
		queued: player.queue.current !== null && userTracks.length > 0,
		position,
		waitMs: estimateWaitMs(player, userTracks.slice(0, position - 1))
	};
}

function estimateWaitMs(player: Player, ahead: Track[]): number | null {
	const current = player.queue.current;
	if (!current || [current, ...ahead].some((t) => t.info.isStream)) return null;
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

	const content = `### ${emoji('clipboard')} 재생목록의 노래 ${tracks.length}곡이 추가되었어요.\n-# **${playlist.name || '플레이리스트'}** (${playlistDuration})`;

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
	const container = trackAdded({ ...trackAddedProps(player, selectedTrack), queued: player.queue.current !== null });

	const askText = `### ${emoji('scroll')} 플레이리스트의 나머지 곡들도 추가하시겠어요?\n**${playlist.name || '플레이리스트'}**에 ${remainTracks.length}곡이 더 있어요.`;

	addSeparator(container);
	container.addTextDisplayComponents(new TextDisplayBuilder().setContent(askText));

	const buttons = [
		new ButtonBuilder()
			.setLabel(`나머지 ${remainTracks.length}곡 추가`)
			.setStyle(ButtonStyle.Success)
			.setCustomId(playlistAddId.encode('addRemaining'))
			.setEmoji(emoji('plus')),
		new ButtonBuilder()
			.setLabel('현재 곡만 재생')
			.setStyle(ButtonStyle.Secondary)
			.setCustomId(playlistAddId.encode('skipRemaining'))
			.setEmoji(emoji('arrow_forward'))
	];

	const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
	container.addActionRowComponents(actionRow);

	return container;
}
