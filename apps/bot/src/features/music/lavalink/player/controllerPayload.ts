import type { ContainerBuilder } from 'discord.js';
import { controllerView, type PlaybackSource } from '../../discord/views/controller.ts';
import type { CustomPlayer } from './customPlayer.ts';
import type { LavalinkDeps } from '../deps.ts';
import { requesterIdOf, requesterUsernameOf, resolveRequesterName } from '../requester.ts';
import { nowPlayingTrack } from './nowPlaying.ts';
import type { LyricSlot } from './lyricCues.ts';
import { withGuildTheme } from '../../../../lib/guildTheme.ts';

function playbackSource(deps: LavalinkDeps, player: CustomPlayer): PlaybackSource {
	const track = nowPlayingTrack(player);
	// lavalink-client가 voiceChannelId를 비우는 순간에도 이름이 유지되도록 options.voiceChannelId를 대신 써요.
	const voiceChannelId = player.voiceChannelId ?? player.options?.voiceChannelId;
	const channel = voiceChannelId ? deps.client.channels.cache.get(voiceChannelId) : undefined;
	return {
		requester: resolveRequesterName(deps, player, requesterIdOf(track), requesterUsernameOf(track)),
		channel: channel && 'name' in channel && channel.name ? { id: channel.id, name: channel.name } : null
	};
}

/** channelId는 이 화면을 올릴 채널이에요. 음악 고정 채널이면 고정 패널 모양으로 그려요. onRender는 그리기 직전에 불러서 그때의 가사를 받아요. */
export async function buildControllerView(
	deps: LavalinkDeps,
	player: CustomPlayer,
	volume: number,
	channelId: string | null,
	onRender?: () => LyricSlot | null
): Promise<ContainerBuilder> {
	const guild = await deps.guildService.getGuild(player.guildId);
	return withGuildTheme(
		player.guildId,
		async () => guild.themePreset,
		() =>
			controllerView({
				player,
				volume,
				autoplay: guild.related,
				source: playbackSource(deps, player),
				pinned: channelId !== null && channelId === guild.panelChannelId,
				lyric: onRender?.()
			}),
		{ fresh: true }
	);
}
