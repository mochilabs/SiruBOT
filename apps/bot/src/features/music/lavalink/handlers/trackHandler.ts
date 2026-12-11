import { LavalinkManager, Track, TrackEndEvent, TrackExceptionEvent, TrackStartEvent, TrackStuckEvent, UnresolvedTrack } from 'lavalink-client';
import { BaseLavalinkHandler } from './base.ts';
import { CustomPlayer } from '../player/customPlayer.ts';
import { PlaybackWatchdog, ServerTrackProbe } from './playbackWatchdog.ts';
import { QueueAdvancer } from './queueAdvancer.ts';
import { TrackStartOrchestrator } from './trackStartOrchestrator.ts';
import type { LavalinkDeps } from '../deps.ts';

export interface TrackTransitionHost {
	hasWatchdog(guildId: string): boolean;
	armWatchdog(player: CustomPlayer, serverActiveObserved?: number): void;
	armWatchdogUnlessStarted(player: CustomPlayer): void;
	clearWatchdog(guildId: string): void;
	setLastStarted(player: CustomPlayer, track: Track | null): void;
	clearReconcile(guildId: string): void;
	isTransitionAlreadyStarted(player: CustomPlayer, ended: Track | UnresolvedTrack | null): boolean;
	fetchServerTrack(player: CustomPlayer): Promise<ServerTrackProbe>;
	startClientOwnedTrack(player: CustomPlayer): Promise<void>;
	finishQueue(player: CustomPlayer): Promise<void>;
	clearAdvancePending(guildId: string): void;
	continueAfterTtsClip(player: CustomPlayer, track: Track | null): Promise<void>;
	quietEndTts(player: CustomPlayer): Promise<void>;
}

const EVENT_DISPATCH = [
	['trackStart', 'handleTrackStart'],
	['trackEnd', 'handleTrackEnd'],
	['trackStuck', 'handleTrackStuck'],
	['trackError', 'handleTrackError'],
	['queueEnd', 'handleQueueEnd'],
	['playerDestroy', 'handlePlayerDestroy']
] as const;

export class TrackHandler extends BaseLavalinkHandler implements TrackTransitionHost {
	private readonly playbackWatchdog: PlaybackWatchdog;
	private readonly queueAdvancer: QueueAdvancer;
	private readonly trackStartOrchestrator: TrackStartOrchestrator;
	private readonly listeners: Array<{ event: string; handler: (...args: any[]) => void }> = [];

	constructor(
		deps: LavalinkDeps,
		private readonly lavalinkManager: LavalinkManager<CustomPlayer>
	) {
		super(deps, 'trackHandler');

		this.playbackWatchdog = new PlaybackWatchdog(this, this.logger, lavalinkManager, deps);
		this.queueAdvancer = new QueueAdvancer(this, this.logger, lavalinkManager, deps);
		this.trackStartOrchestrator = new TrackStartOrchestrator(this, this.logger, lavalinkManager, deps);

		for (const [event, method] of EVENT_DISPATCH) {
			const bound = this.wrapAsyncHandler((...args: any[]) => (this[method] as (...a: any[]) => unknown)(...args), event);
			this.lavalinkManager.on(event as never, bound as never);
			this.listeners.push({ event, handler: bound });
		}
	}

	private handleTrackStart = (p: CustomPlayer, t: Track | null, e: TrackStartEvent) => this.trackStartOrchestrator.handleTrackStart(p, t, e);
	private handleTrackEnd = (p: CustomPlayer, t: Track | null, e: TrackEndEvent) => this.queueAdvancer.handleTrackEnd(p, t, e);
	private handleTrackStuck = (p: CustomPlayer, t: Track | UnresolvedTrack | null, e: TrackStuckEvent) =>
		this.queueAdvancer.handleTrackStuck(p, t, e);
	private handleTrackError = (p: CustomPlayer, t: Track | UnresolvedTrack | null, e: TrackExceptionEvent) =>
		this.queueAdvancer.handleTrackError(p, t, e);
	private handleQueueEnd = (p: CustomPlayer, t: Track | UnresolvedTrack | null, e: TrackEndEvent | TrackStuckEvent | TrackExceptionEvent) =>
		this.queueAdvancer.handleQueueEnd(p, t, e);
	private handlePlayerDestroy = (p: CustomPlayer) => this.queueAdvancer.handlePlayerDestroy(p);

	public hasWatchdog = (guildId: string) => this.playbackWatchdog.hasWatchdog(guildId);
	public armWatchdog = (player: CustomPlayer, serverActiveObserved = 0) => this.playbackWatchdog.armWatchdog(player, serverActiveObserved);
	public armWatchdogUnlessStarted = (player: CustomPlayer) => this.playbackWatchdog.armWatchdogUnlessStarted(player);
	public clearWatchdog = (guildId: string) => this.playbackWatchdog.clearWatchdog(guildId);
	public setLastStarted = (player: CustomPlayer, track: Track | null) => this.playbackWatchdog.setLastStarted(player, track);
	public clearReconcile = (guildId: string) => this.playbackWatchdog.clearReconcile(guildId);
	public isTransitionAlreadyStarted = (player: CustomPlayer, ended: Track | UnresolvedTrack | null) =>
		this.playbackWatchdog.isTransitionAlreadyStarted(player, ended);
	public fetchServerTrack = (player: CustomPlayer) => this.playbackWatchdog.fetchServerTrack(player);

	public startClientOwnedTrack = (player: CustomPlayer) => this.queueAdvancer.startClientOwnedTrack(player);
	public finishQueue = (player: CustomPlayer) => this.queueAdvancer.finishQueue(player);
	public clearAdvancePending = (guildId: string) => this.queueAdvancer.clearAdvancePending(guildId);

	public continueAfterTtsClip = (player: CustomPlayer, track: Track | null) => this.trackStartOrchestrator.continueAfterTtsClip(player, track);
	public quietEndTts = (player: CustomPlayer) => this.trackStartOrchestrator.quietEndTts(player);

	public cleanup() {
		this.playbackWatchdog.cleanup();
		this.queueAdvancer.cleanup();
		for (const { event, handler } of this.listeners) {
			this.lavalinkManager.off(event as never, handler as never);
		}
		this.listeners.length = 0;
	}
}
