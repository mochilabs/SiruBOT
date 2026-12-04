import { DestroyReasonsType, LavalinkManager, PlayerJson, RepeatMode } from 'lavalink-client';
import { BaseLavalinkHandler } from './base.ts';
import { CustomPlayer } from '../player/customPlayer.ts';
import { isPlayerDestroying, publishPlayerEnded, publishPlayerState } from '../playerStatePublisher.ts';
import { nowPlayingTrack } from '../player/nowPlaying.ts';
import { isTtsClip } from '../requester.ts';
import type { LavalinkDeps } from '../deps.ts';

export class PlayerHandler extends BaseLavalinkHandler {
	private readonly listeners: Array<{ event: string; handler: (...args: any[]) => void }> = [];

	constructor(
		deps: LavalinkDeps,
		private readonly lavalinkManager: LavalinkManager<CustomPlayer>
	) {
		super(deps, 'playerHandler');

		this.listen('playerCreate', this.wrapAsyncHandler(this.handlePlayerCreate.bind(this), 'playerCreate'));
		this.listen('playerDestroy', this.wrapAsyncHandler(this.handlePlayerDestroy.bind(this), 'playerDestroy'));
		this.listen('playerDisconnect', this.handlePlayerDisconnect.bind(this));
		this.listen('playerMove', this.handlePlayerMove.bind(this));
		this.listen('playerUpdate', this.wrapAsyncHandler(this.handlePlayerUpdate.bind(this), 'playerUpdate'));
	}

	private listen(event: string, handler: (...args: any[]) => void): void {
		this.lavalinkManager.on(event as never, handler as never);
		this.listeners.push({ event, handler });
	}

	private async handlePlayerCreate(player: CustomPlayer) {
		this.logger.info(`Player created: ${player.guildId}`);

		this.logger.trace(`Setting volume and repeat mode for player: ${player.guildId}`);
		const guildConfig = await this.deps.guildService.getGuild(player.guildId);
		void player.deleteSponsorBlock().catch(() => null);

		const VALID_REPEAT_MODES = ['off', 'track', 'queue'] as const;
		const repeatMode: RepeatMode = VALID_REPEAT_MODES.includes(guildConfig.repeat as (typeof VALID_REPEAT_MODES)[number])
			? (guildConfig.repeat as RepeatMode)
			: 'off';

		await Promise.all([
			player.setVolume(guildConfig.volume),
			player.setRepeatMode(repeatMode),
			this.deps.redisStore.getPlayerSaver().set(player),
			this.deps.mixerService.pushCrossfadeConfig(player).catch((error) => {
				this.logger.warn(`[mixer] crossfade config push failed (guild ${player.guildId}): ${error}`);
			})
		]);
	}

	private async handlePlayerDestroy(player: CustomPlayer, _reason: DestroyReasonsType | undefined) {
		this.logger.info(`Player destroyed: ${player.guildId}`);
		this.deps.redisStore.getPlayerSaver().delete(player.guildId);
		this.deps.redisStore.getQueueStore().delete(player.guildId);
		this.deps.mixerService.markFiltersStale(player.guildId);
		this.deps.sponsorBlockService.stop(player);
		player.playing = false;
		player.paused = false;
		publishPlayerEnded(this.deps, player);
		await this.deps.playerNotifier.onPlayerDestroy(player);
	}

	private handlePlayerDisconnect(_player: CustomPlayer, _voiceChannelId: string) {
		this.logger.info(`Player disconnected: ${_player.guildId}`);
	}

	private handlePlayerMove(player: CustomPlayer, _oldChannelId: string, newChannelId: string) {
		this.logger.info(`Player moved: ${player.guildId}`);
		const current = nowPlayingTrack(player);
		this.deps.voiceStatus.moveTo(
			player.guildId,
			newChannelId,
			current && !isTtsClip(current)
				? { title: current.info.title ?? '알 수 없는 곡', author: current.info.author ?? '알 수 없는 아티스트' }
				: null
		);
	}

	private async handlePlayerUpdate(_oldPlayerJson: PlayerJson, newPlayer: CustomPlayer) {
		// A save racing handlePlayerDestroy's delete() would bring the player back on the next restart.
		if (isPlayerDestroying(newPlayer)) return;
		await Promise.all([this.deps.redisStore.getPlayerSaver().set(newPlayer), this.deps.playerNotifier.onPlayerUpdate(newPlayer)]);
		publishPlayerState(this.deps, newPlayer, { source: 'playerUpdate' });

		this.deps.sponsorBlockService.tick(newPlayer);
	}

	public cleanup() {
		for (const { event, handler } of this.listeners) {
			this.lavalinkManager.off(event as never, handler as never);
		}
		this.listeners.length = 0;
	}
}
