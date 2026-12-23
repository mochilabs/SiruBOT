import { emoji, createContainer, formatTrack } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { Track } from 'lavalink-client';
import { addTextWithThumbnail } from './play.ts';

type voteSkipProps = {
	requiredVotes: number;
	votes: number;
	trackToSkip: Track;
	nextTrack?: Track;
	customId: string;
	forceCustomId?: string;
};

const formatOptions = { showLength: true, withMarkdownURL: true, timeType: 'seconds', cleanTitle: true } as const;

export function voteSkip({ requiredVotes, votes, trackToSkip, nextTrack, customId, forceCustomId }: voteSkipProps) {
	const containerComponent = createContainer();
	addTextWithThumbnail(
		containerComponent,
		`${emoji('arrow_forward')} 투표로 노래를 건너뛸까요?\n### ${formatTrack(trackToSkip, { showLength: true, withMarkdownURL: true, timeType: 'seconds' })}${nextTrack ? '\n\nㄴ 다음 곡: ' + formatTrack(nextTrack, { showLength: true, withMarkdownURL: true, timeType: 'seconds' }) : ''}\n-# 투표는 **30초** 동안 진행돼요.`,
		trackToSkip.info.artworkUrl
	);

	const voteSkipButton = new ButtonBuilder()
		.setCustomId(customId)
		.setEmoji(emoji('arrow_forward'))
		.setStyle(ButtonStyle.Primary)
		.setLabel(`건너뛰기 (${votes}/${requiredVotes})`);
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(voteSkipButton);
	if (forceCustomId) {
		row.addComponents(new ButtonBuilder().setCustomId(forceCustomId).setStyle(ButtonStyle.Secondary).setLabel('DJ로 바로 넘기기'));
	}
	containerComponent.addActionRowComponents(row);

	return containerComponent;
}

type trackSkippedProps = {
	track: Track;
};

export function trackSkipped({ track }: trackSkippedProps) {
	const containerComponent = createContainer();

	addTextWithThumbnail(
		containerComponent,
		`${emoji('arrow_forward')} 노래를 건너뛰었어요.\n### ${formatTrack(track, formatOptions)}`,
		track.info.artworkUrl
	);
	return containerComponent;
}

export function trackRelatedSkipped({ track }: trackSkippedProps) {
	const containerComponent = createContainer();
	addTextWithThumbnail(
		containerComponent,
		`${emoji('arrow_forward')} 추천 곡을 건너뛰었어요.\n### ${formatTrack(track, formatOptions)}`,
		track.info.artworkUrl
	);
	return containerComponent;
}

export function trackSkippedTo({ track, to }: trackSkippedProps & { to: number }) {
	const containerComponent = createContainer();
	addTextWithThumbnail(
		containerComponent,
		`${emoji('arrow_forward')} ${to}번째 곡으로 건너뛰었어요.\n### ${formatTrack(track, formatOptions)}`,
		track.info.artworkUrl
	);
	return containerComponent;
}

type trackSkippedByVoteProps = trackSkippedProps & Pick<voteSkipProps, 'votes'>;

export function trackSkippedByVote({ track, votes }: trackSkippedByVoteProps) {
	const containerComponent = createContainer();

	addTextWithThumbnail(
		containerComponent,
		`${emoji('arrow_forward')} 투표로 노래를 건너뛰었어요. (${votes}표) \n### ${formatTrack(track, formatOptions)}`,
		track.info.artworkUrl
	);
	return containerComponent;
}

export function trackSkippedByDj({ track }: trackSkippedProps) {
	const containerComponent = createContainer();
	addTextWithThumbnail(
		containerComponent,
		`${emoji('arrow_forward')} DJ가 노래를 바로 넘겼어요.\n### ${formatTrack(track, formatOptions)}`,
		track.info.artworkUrl
	);
	return containerComponent;
}

export function alreadySkipped() {
	return createContainer().addTextDisplayComponents((textDisplay) =>
		textDisplay.setContent(`${emoji('arrow_forward')} 이미 다음 곡이 재생 중이에요.`)
	);
}

export function voteSkipTimeout({ requiredVotes, votes }: Pick<voteSkipProps, 'requiredVotes' | 'votes'>) {
	return createContainer().addTextDisplayComponents((textDisplay) =>
		textDisplay.setContent(`${emoji('arrow_forward')} 투표 시간이 종료됐어요.
-# **${votes}**표 / **${requiredVotes}**표 필요`)
	);
}
