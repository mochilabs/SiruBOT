import type { ContainerBuilder } from 'discord.js';
import { controllerView } from '../../discord/views/controller.ts';
import type { CustomPlayer } from './customPlayer.ts';
import type { LavalinkDeps } from '../deps.ts';
import type { PanelLyricFrame } from './lyricCues.ts';
import { withGuildTheme } from '../../../../lib/guildTheme.ts';

/** channelId는 이 화면을 올릴 채널이에요. 음악 고정 채널이면 고정 패널 모양으로 그려요. onRender는 그리기 직전에 불러서 그때의 가사를 받아요. */
export async function buildControllerView(
	deps: LavalinkDeps,
	player: CustomPlayer,
	volume: number,
	channelId: string | null,
	onRender?: () => PanelLyricFrame | null,
	showMore = false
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
				pinned: channelId !== null && channelId === guild.panelChannelId,
				lyric: onRender?.(),
				showMore
			}),
		{ fresh: true }
	);
}
