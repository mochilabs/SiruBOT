import { LavalinkManager } from 'lavalink-client';
import { NodeHandler } from './nodeHandler.ts';
import { PlayerHandler } from './playerHandler.ts';
import { TrackHandler } from './trackHandler.ts';
import { clearMixerRuntime } from './mixerHandlers.ts';
import { CustomPlayer } from '../player/customPlayer.ts';
import type { LavalinkDeps } from '../deps.ts';

export class LavalinkHandler {
	private nodeHandler: NodeHandler;
	private playerHandler: PlayerHandler;
	private trackHandler: TrackHandler;

	constructor(
		private readonly lavalinkManager: LavalinkManager<CustomPlayer>,
		deps: LavalinkDeps
	) {
		this.nodeHandler = new NodeHandler(deps, lavalinkManager.nodeManager);
		this.playerHandler = new PlayerHandler(deps, lavalinkManager);
		this.trackHandler = new TrackHandler(deps, lavalinkManager);
	}

	public cleanup() {
		for (const player of this.lavalinkManager.players.values()) {
			clearMixerRuntime(player);
		}
		this.nodeHandler.cleanup();
		this.playerHandler.cleanup();
		this.trackHandler.cleanup();
	}
}
