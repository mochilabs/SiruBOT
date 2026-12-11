import { addSeparator, createContainer, createThumbnail, emoji } from '@sirubot/utils';
import { SectionBuilder, TextDisplayBuilder } from 'discord.js';
import { Player, Track } from 'lavalink-client';
import { buildFooterSegments, buildTrackDisplay } from './controller.ts';

type NowPlayingViewProps = {
	player: Player;
	track: Track;
};

export function nowplaying({ player, track }: NowPlayingViewProps) {
	const containerComponent = createContainer();

	const nowplayingTextDisplay = new TextDisplayBuilder().setContent(buildTrackDisplay(player, track, { progressEmoji: true }).join('\n'));

	if (track.info.artworkUrl) {
		const titleSection = new SectionBuilder().addTextDisplayComponents(nowplayingTextDisplay);
		titleSection.setThumbnailAccessory(createThumbnail(track.info.artworkUrl));
		containerComponent.addSectionComponents(titleSection);
	} else {
		containerComponent.addTextDisplayComponents(nowplayingTextDisplay);
	}

	if (player.queue.tracks.length > 0) {
		addSeparator(containerComponent);
	}
	containerComponent.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${buildFooterSegments(player).join(' ')}`));

	return containerComponent;
}

export function nowplayingEmpty() {
	return createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji('volume_muted')} 현재 재생 중인 곡이 없어요.`));
}
