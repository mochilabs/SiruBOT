import type { LavalinkDeps } from '../deps.ts';
import type { CustomPlayer } from '../player/customPlayer.ts';
import { clearMixerRuntime } from './mixerHandlers.ts';

/**
 * `deletePlayer()`는 `playerDestroy` 이벤트를 발생시키지 않아 고아 플레이어를 치울 때
 * SponsorBlock·믹서 런타임·노티파이어 타이머가 누수되지 않도록 한곳에서 정리해요.
 */
export async function cleanupOrphanPlayerRuntime(deps: LavalinkDeps, player: CustomPlayer): Promise<void> {
	deps.sponsorBlockService.stop(player);
	clearMixerRuntime(player);
	deps.mixerService.markFiltersStale(player.guildId);
	player.playing = false;
	player.paused = false;
	await deps.playerNotifier.onPlayerDestroy(player).catch(() => null);
}
