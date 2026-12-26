import { container } from '@sapphire/framework';
import { ButtonInteraction, ComponentType, ContainerBuilder, MessageFlags, type RepliableInteraction } from 'discord.js';
import type { Player, SearchResult, Track, UnresolvedTrack } from 'lavalink-client';
import * as view from '../views/play.ts';
import { playlistAddId } from '../customIds.ts';
import { createComponentSession, type ComponentSession } from '../../../../lib/componentSession.ts';
import type { MusicPlayResult } from '../../application/play.ts';

export type PlayTrack = Track | UnresolvedTrack;
type PlayPlaylist = NonNullable<SearchResult['playlist']>;
export type PlayResult = MusicPlayResult<Player, PlayTrack, PlayPlaylist>;

export async function trackPlayFeedback(
	player: Player,
	track: PlayTrack,
	userId: string,
	wasIdle: boolean,
	{ fromDashboard }: { fromDashboard?: view.DashboardSource } = {}
): Promise<ContainerBuilder[]> {
	if (wasIdle && (await container.audioService.isControllerEnabled(player.guildId))) {
		return [view.playStarted({ track: track as Track, userId, fromDashboard })];
	}
	return [view.trackAdded({ ...view.trackAddedProps(player, track as Track), fromDashboard })];
}

export function playlistQueuedCard(playlist: PlayPlaylist, tracks: PlayTrack[]) {
	return view.playlistQueued({ playlist, tracks: tracks as Track[] });
}

/** 한 곡만 넣은 재생목록 링크에서 나머지도 넣을지 물어요. 답이 없거나 한 곡이면 `showSelected`로 곡 카드를 보여줘요. */
export async function promptRemainingPlaylist(
	interaction: RepliableInteraction<'cached'>,
	{ player, remaining, selectedTrack, playlist }: { player: Player; remaining: PlayTrack[]; selectedTrack: Track; playlist: PlayPlaylist },
	showSelected: () => Promise<void>
): Promise<void> {
	const askReply = await interaction.editReply({
		flags: MessageFlags.IsComponentsV2,
		components: [view.askPlaylistAdd({ playlist, selectedTrack, remainTracks: remaining as Track[], player })],
		allowedMentions: { users: [], roles: [] }
	});

	let pressed = false;
	const handleButton = async (button: ButtonInteraction<'cached'>, session: ComponentSession) => {
		if (pressed) return;
		pressed = true;
		await button.deferUpdate();
		session.settle();
		// The player went away: fall back to the added-track card instead of leaving the button dead.
		if (!player.connected || playlistAddId.decode(button.customId)?.action !== 'addRemaining') {
			await showSelected();
			return;
		}
		await container.musicPlay.enqueue(player, remaining);
		await interaction.editReply({
			flags: MessageFlags.IsComponentsV2,
			components: [playlistQueuedCard(playlist, remaining)],
			allowedMentions: { users: [], roles: [] }
		});
	};

	createComponentSession<ButtonInteraction<'cached'>>(askReply, {
		owner: { userId: interaction.user.id, accept: (component) => playlistAddId.decode(component.customId) !== null },
		time: 30_000,
		componentType: ComponentType.Button,
		logger: container.logger,
		onCollect: handleButton,
		onTimeout: showSelected
	});
}
