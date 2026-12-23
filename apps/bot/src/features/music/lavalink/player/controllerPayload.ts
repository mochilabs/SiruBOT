import type { ContainerBuilder } from 'discord.js';
import { controllerView } from '../../discord/views/controller.ts';
import type { CustomPlayer } from './customPlayer.ts';
import type { LavalinkDeps } from '../deps.ts';
import { withGuildTheme } from '../../../../lib/guildTheme.ts';

export async function buildControllerView(deps: LavalinkDeps, player: CustomPlayer, volume: number): Promise<ContainerBuilder> {
	const guild = await deps.guildService.getGuild(player.guildId);
	return withGuildTheme(
		player.guildId,
		async () => guild.themePreset,
		() => controllerView({ player, volume, autoplay: guild.related }),
		{ fresh: true }
	);
}
