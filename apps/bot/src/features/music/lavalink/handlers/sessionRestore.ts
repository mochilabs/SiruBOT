import { ChannelType } from 'discord.js';
import { InvalidLavalinkRestRequest, LavalinkNode, LavalinkPlayer, type Track } from 'lavalink-client';
import type { ILogObj, Logger } from 'tslog';
import { NodeSessionStore } from '../redisStore.ts';
import type { CustomPlayer } from '../player/customPlayer.ts';
import { restoreFilterState } from '../player/audioFilters.ts';
import type { LavalinkDeps } from '../deps.ts';
import type { CachedPlayerSaver } from '../player/playerSaver.ts';
import { getTargetNextTrack, getTrackUid } from '../queue/queueWrapper.ts';
import { commitLocal, isOverrideInFlight } from './mixerHandlers.ts';
import { cleanupOrphanPlayerRuntime } from './playerCleanup.ts';
import { isSameEncodedTrack, normalizeTrackEncoded, syncQueueToNowPlaying } from './playbackWatchdog.ts';
import { withoutIdleCarrier } from './idleCarrier.ts';
type SavedPlayer = NonNullable<Awaited<ReturnType<CachedPlayerSaver['get']>>>;

const FRESH_RESTORE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
// Long enough for a deploy that also restarts the shard manager, which hands out no shards for its first 90 seconds.
export const RESUME_TIMEOUT_SECONDS = 300;
// Discord drops the voice of a bot that went away after about this long, and the song stops there.
const VOICE_KEPT_MS = 90_000;
const GUILD_WAIT_TIMEOUT_MS = 90_000;
const GUILD_WAIT_POLL_MS = 500;
const GUILD_OUTAGE_POLL_MS = 5_000;
const SONG_END_MARGIN_MS = 1_500;
const RESUME_STALE_THRESHOLD_MS = 5 * 60 * 1000;
// lavalink-client's text for a 404; it carries no status.
const PLAYER_NOT_FOUND = 'Node Request resulted into an error';
const RESTORE_BATCH_SIZE = 10;
const VOICE_LEAVE_TIMEOUT_MS = 5_000;
const VOICE_LEAVE_POLL_MS = 100;
const PLAYER_LIST_RETRY_DELAYS_MS = [1_000, 3_000, 5_000];
function delay(ms: number): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, ms);
	return promise;
}

export class SessionRestoreEngine {
	private readonly restoreTimers = new Set<NodeJS.Timeout>();
	private readonly orphanPlayers = new WeakSet<CustomPlayer>();

	constructor(
		private readonly deps: LavalinkDeps,
		private readonly logger: Logger<ILogObj>
	) {}

	public markOrphanPlayers(players: Iterable<CustomPlayer>): void {
		for (const player of players) this.orphanPlayers.add(player);
	}

	public clearOrphanPlayer(player: CustomPlayer): void {
		this.orphanPlayers.delete(player);
	}

	public async saveNodeSession(node: LavalinkNode): Promise<void> {
		if (!node.sessionId) return;
		// lavalink-client reconnects with options.sessionId, which otherwise stays at the one read on boot.
		node.options.sessionId = node.sessionId;
		if (!this.deps.shardInfo) return;
		try {
			const shardKey = NodeSessionStore.makeShardKey(this.deps.shardInfo.shardIds);
			await this.deps.redisStore.getNodeSessionStore().save(node.id, node.sessionId, shardKey);
		} catch (error) {
			this.logger.warn(`Failed to save session for node ${node.id}: ${error}`);
		}
	}

	public handleReadyOp(node: LavalinkNode, needsFreshRestore: boolean): void {
		// Defer to next tick: 'raw' fires before lavalink-client assigns node.sessionId.
		const timer = setTimeout(() => {
			this.restoreTimers.delete(timer);
			void this.saveNodeSession(node);
			if (node.sessionId) void node.updateSession(true, RESUME_TIMEOUT_SECONDS).catch(() => null);
			if (needsFreshRestore) {
				this.logger.info(`Node ${node.options.id} started a fresh session: restoring players from store`);
				void this.restoreFreshSession(node).catch((error) => this.logger.error(`Fresh session restore failed: ${error}`));
			}
		}, 0);
		this.restoreTimers.add(timer);
	}

	public async handleResumedPlayers(
		node: LavalinkNode,
		payload: {
			resumed: true;
			sessionId: string;
			op: 'ready';
		},
		players: LavalinkPlayer[] | InvalidLavalinkRestRequest
	) {
		if (!Array.isArray(players)) {
			throw new Error('Resume players is not an array');
		}
		if (players.length === 0) {
			// lavalink-client also reports an empty list when fetching the players failed.
			const savedHere = await this.listGuildsSavedOn(node);
			if (savedHere.length === 0) return;
			const refetched = await this.refetchPlayers(node);
			if (!refetched) {
				this.logger.warn(`Player list unavailable on node ${node.options.id}: restoring ${savedHere.length} saved player(s) instead`);
				await this.restoreSavedGuilds(node, savedHere);
				return;
			}
			players = refetched;
		}
		this.logger.debug(`Resuming players on node (${node.options.id}) session id (${payload.sessionId}) with ${players.length} players`);
		const startTime = Date.now();
		const playerSaver = this.deps.redisStore.getPlayerSaver();
		const BATCH_SIZE = RESTORE_BATCH_SIZE;

		const validPlayers: LavalinkPlayer[] = [];
		const pendingGuildPlayers: LavalinkPlayer[] = [];
		players.map(withoutIdleCarrier).forEach((lavalinkPlayer) => {
			if (this.hasMovedAway(node, lavalinkPlayer.guildId)) {
				this.logger.info(`Player at ${lavalinkPlayer.guildId} lives on another node now, destroying the one left on ${node.options.id}`);
				void node
					.destroyPlayer(lavalinkPlayer.guildId)
					.catch((error) => this.logger.warn(`Failed to destroy the player left at ${lavalinkPlayer.guildId}: ${error}`));
				return;
			}
			if (!this.hasGuildArrived(lavalinkPlayer.guildId)) {
				pendingGuildPlayers.push(lavalinkPlayer);
				return;
			}

			if (lavalinkPlayer.state.time && startTime - lavalinkPlayer.state.time > RESUME_STALE_THRESHOLD_MS) {
				this.logger.debug(
					`Skipping stale player at ${lavalinkPlayer.guildId} (last update: ${Math.round((startTime - lavalinkPlayer.state.time) / 1000)}s ago)`
				);
				playerSaver.delete(lavalinkPlayer.guildId);
				return;
			}

			validPlayers.push(lavalinkPlayer);
		});

		this.logger.debug(
			`Filtered ${players.length} -> ${validPlayers.length} valid + ${pendingGuildPlayers.length} pending (guild cache) players for resume`
		);

		for (let i = 0; i < validPlayers.length; i += BATCH_SIZE) {
			const batch = validPlayers.slice(i, i + BATCH_SIZE);
			const results = await Promise.allSettled(
				batch.map((lavalinkPlayer) => this.resumeSinglePlayer(node, lavalinkPlayer, playerSaver, startTime))
			);

			for (const result of results) {
				if (result.status === 'rejected') {
					this.logger.error(`Failed to resume a player:`, result.reason);
				}
			}
		}

		for (const pending of pendingGuildPlayers) {
			this.scheduleResumeRetry(node, pending, playerSaver, startTime, 0, node.sessionId);
		}

		this.logger.info(`Resume completed in ${Date.now() - startTime}ms (${validPlayers.length} players)`);
	}

	private hasMovedAway(node: LavalinkNode, guildId: string): boolean {
		const player = this.deps.audio.players.get(guildId);
		if (!player?.node || player.node.id === node.id) return false;
		// changeNode() switches the reference before it can fail, so a failed migration still belongs to this node.
		const migrationFailed = this.orphanPlayers.has(player) && player.getData('internal_nodeChanging') !== true;
		if (!migrationFailed) return true;
		void player.node.destroyPlayer(guildId).catch(() => null);
		player.node = node;
		return false;
	}

	private async refetchPlayers(node: LavalinkNode): Promise<LavalinkPlayer[] | null> {
		for (const waitMs of PLAYER_LIST_RETRY_DELAYS_MS) {
			await delay(waitMs);
			const players = await node.fetchAllPlayers().catch((error: unknown) => {
				this.logger.warn(`Fetching players on node ${node.options.id} failed: ${error}`);
				return null;
			});
			if (Array.isArray(players)) return players;
		}
		return null;
	}

	private async listGuildsSavedOn(node: LavalinkNode): Promise<string[]> {
		const playerSaver = this.deps.redisStore.getPlayerSaver();
		const owned = (await playerSaver.listGuildIds()).filter((guildId) => this.isOwnedByThisShard(guildId));
		const saved = await Promise.all(owned.map(async (guildId) => ({ guildId, nodeId: (await playerSaver.get(guildId))?.nodeId })));
		return saved.filter(({ nodeId }) => nodeId === node.id).map(({ guildId }) => guildId);
	}

	public scheduleResumeRetry(
		node: LavalinkNode,
		lavalinkPlayer: LavalinkPlayer,
		playerSaver: ReturnType<typeof this.deps.redisStore.getPlayerSaver>,
		startTime: number,
		attempt: number,
		sessionId: string | null | undefined
	): void {
		const guildId = lavalinkPlayer.guildId;
		if (this.deps.audio.players.has(guildId)) return;
		const timedOut = (attempt + 1) * GUILD_WAIT_POLL_MS > GUILD_WAIT_TIMEOUT_MS;
		const retryIn = (delayMs: number) => {
			const timer = setTimeout(() => {
				this.restoreTimers.delete(timer);
				this.scheduleResumeRetry(node, lavalinkPlayer, playerSaver, startTime, attempt + 1, sessionId);
			}, delayMs);
			this.restoreTimers.add(timer);
		};
		if (this.hasGuildArrived(guildId)) {
			this.resumeLatestPlayer(node, lavalinkPlayer, playerSaver, sessionId).catch((error) => {
				this.logger.error(`Failed to resume player at ${guildId} (retry): ${error}`);
				if (!timedOut) retryIn(GUILD_WAIT_POLL_MS);
			});
			return;
		}
		// A guild that is still listed is only down at Discord, so its player waits for it.
		if (timedOut && !this.deps.client.guilds.cache.has(guildId)) {
			this.logger.info(`Resume cancelled at ${guildId}: guild gone for ${GUILD_WAIT_TIMEOUT_MS}ms`);
			void node.destroyPlayer(guildId).catch(() => null);
			void playerSaver.delete(guildId).catch(() => null);
			return;
		}
		retryIn(timedOut ? GUILD_OUTAGE_POLL_MS : GUILD_WAIT_POLL_MS);
	}

	/** The song can change while the guild is on its way, so ask the server again before taking the player over. */
	private async resumeLatestPlayer(
		node: LavalinkNode,
		listed: LavalinkPlayer,
		playerSaver: ReturnType<typeof this.deps.redisStore.getPlayerSaver>,
		sessionId: string | null | undefined
	): Promise<void> {
		const { guildId } = listed;
		let gone = false;
		const latest = await node.fetchPlayer(guildId).catch((error: unknown) => {
			gone = String(error).includes(PLAYER_NOT_FOUND);
			return null;
		});
		// The next ready lists this player again or restores it from its saved copy.
		if (!node.connected || node.sessionId !== sessionId) return;
		if (gone) {
			await this.restoreSavedGuilds(node, [guildId]);
			return;
		}
		const lavalinkPlayer = latest && 'state' in latest ? withoutIdleCarrier(latest) : listed;
		await this.resumeSinglePlayer(node, lavalinkPlayer, playerSaver, Date.now(), listed.track);
	}

	public async resumeSinglePlayer(
		node: LavalinkNode,
		lavalinkPlayer: LavalinkPlayer,
		playerSaver: ReturnType<typeof this.deps.redisStore.getPlayerSaver>,
		startTime: number,
		lastSeenTrack?: LavalinkPlayer['track']
	) {
		const existingPlayer = this.deps.audio.players.get(lavalinkPlayer.guildId);
		if (existingPlayer) {
			await this.deps.mixerService.ensureMixerFilter(existingPlayer).catch((error) => {
				this.logger.warn(`Failed to restore mixer config at ${lavalinkPlayer.guildId}: ${error}`);
			});
			// lavalink-client sets playing=false on every player of a closed socket and nothing restores it until the next
			// trackStart; a stale false skips mixer invalidation, so an armed recommendation would outrun a user request.
			if (existingPlayer.node?.id === node.id) {
				existingPlayer.paused = lavalinkPlayer.paused;
				existingPlayer.playing = !lavalinkPlayer.paused && !!lavalinkPlayer.track;
			}
			this.logger.debug(`Client player already exists at ${lavalinkPlayer.guildId}, skipping resume recreate`);
			this.orphanPlayers.delete(existingPlayer);
			return;
		}

		if (lavalinkPlayer.state.time && startTime - lavalinkPlayer.state.time > RESUME_STALE_THRESHOLD_MS) {
			this.logger.info(`Skipping stale player at ${lavalinkPlayer.guildId} (retry path)`);
			await node.destroyPlayer(lavalinkPlayer.guildId).catch(() => null);
			await playerSaver.delete(lavalinkPlayer.guildId).catch(() => null);
			return;
		}

		const savedPlayer = await playerSaver.get(lavalinkPlayer.guildId);
		if (!savedPlayer) {
			this.logger.info(`No saved player at guild ${lavalinkPlayer.guildId}, destroying orphan server player`);
			await node.destroyPlayer(lavalinkPlayer.guildId).catch((error) => {
				this.logger.debug(`Failed to destroy orphan player at ${lavalinkPlayer.guildId}: ${error}`);
			});
			return;
		}
		// Voice can drop while the bot is away, but the server still holds the song and its position: rejoin if someone is there.
		if (!lavalinkPlayer.state.connected && !(await this.isVoiceChannelOccupied(savedPlayer.voiceChannelId))) {
			this.logger.info(`Player at ${lavalinkPlayer.guildId} lost its voice connection and the channel is empty, discarding it`);
			await node.destroyPlayer(lavalinkPlayer.guildId).catch(() => null);
			await this.discardSavedPlayer(lavalinkPlayer.guildId, savedPlayer, playerSaver);
			return;
		}

		const createdPlayer = await this.recreateSavedPlayer(node, lavalinkPlayer.guildId, savedPlayer, {
			volume: this.deps.audio.options.playerOptions?.volumeDecrementer
				? Math.round(lavalinkPlayer.volume / this.deps.audio.options.playerOptions.volumeDecrementer)
				: lavalinkPlayer.volume,
			restoreFilters: true,
			silentSync: true
		});

		const knownTrack = lavalinkPlayer.track ?? lastSeenTrack;
		if (knownTrack) {
			syncQueueToNowPlaying(
				createdPlayer,
				this.deps.audio.utils.buildTrack(knownTrack, createdPlayer.queue.current?.requester || this.deps.client.user)
			);
		}
		const lastTrack = createdPlayer.queue.current;
		const transitionSeq = createdPlayer.mixerRuntime?.transitionSeq;
		if (createdPlayer.transitionState && createdPlayer.queue.current) {
			createdPlayer.transitionState.confirmedNowPlaying = createdPlayer.queue.current;
			createdPlayer.transitionState.lastStartedEncoded =
				typeof createdPlayer.queue.current.encoded === 'string' ? normalizeTrackEncoded(createdPlayer.queue.current.encoded) : null;
		}

		const now = Date.now();
		// state.time is when the server sampled the position; startTime is when this restore began.
		const sampledAt = lavalinkPlayer.state.time ?? startTime;
		createdPlayer.lastPosition = lavalinkPlayer.state.position + (lavalinkPlayer.paused ? 0 : now - sampledAt);
		createdPlayer.lastPositionChange = now;
		createdPlayer.ping.lavalink = lavalinkPlayer.state.ping;
		createdPlayer.restoring = false;

		createdPlayer.paused = lavalinkPlayer.paused;
		createdPlayer.playing = !lavalinkPlayer.paused && !!lavalinkPlayer.track;

		let pluginState: { lastKnownEpoch?: number } | null = null;
		try {
			pluginState = await this.deps.mixerService.getState(createdPlayer);
		} catch {
			this.logger.warn(`Mixer state query failed at ${lavalinkPlayer.guildId}`);
		}
		const queueStore = this.deps.redisStore?.getQueueStore?.();
		const savedQueue = queueStore ? await queueStore.get(lavalinkPlayer.guildId).catch(() => null) : null;
		let rawParsed: { epoch?: number } | null = null;
		try {
			rawParsed = typeof savedQueue === 'string' ? (JSON.parse(savedQueue) as { epoch?: number }) : (savedQueue as { epoch?: number } | null);
		} catch {
			// A corrupt queue must not abort the resume and leave the server player orphaned.
			this.logger.warn(`Corrupted stored queue at ${lavalinkPlayer.guildId}, treating it as empty`);
		}
		const savedEpoch =
			typeof rawParsed?.epoch === 'number' ? rawParsed.epoch : typeof savedPlayer.currentEpoch === 'number' ? savedPlayer.currentEpoch : 1;
		createdPlayer.currentEpoch = Math.max(savedEpoch, pluginState?.lastKnownEpoch ?? 1) + 10;
		if (!createdPlayer.mixerRuntime) {
			createdPlayer.mixerRuntime = {
				pending: new Map(),
				transitionSeq: 0,
				lastTargetUid: null,
				invalidateTimer: null,
				recoveryProbeTimer: null,
				armedStart: null
			};
		}

		const serverTrack = lavalinkPlayer.track?.encoded ?? null;
		if (serverTrack && Array.isArray(createdPlayer.queue?.tracks)) {
			const head = createdPlayer.queue.tracks[0] as Track | undefined;
			if (head && isSameEncodedTrack(head.encoded, serverTrack) && !isSameEncodedTrack(createdPlayer.queue.current?.encoded, serverTrack)) {
				commitLocal(this.deps, createdPlayer, head, { invalidate: false, bumpEpoch: false });
			}
		}

		createdPlayer.mixerRuntime.lastTargetUid = getTrackUid(getTargetNextTrack(createdPlayer));

		await this.deps.mixerService?.ensureMixerFilter?.(createdPlayer)?.catch(() => null);
		await this.deps.mixerService?.reset?.(createdPlayer, createdPlayer.currentEpoch)?.catch((error: unknown) => {
			this.logger.warn(
				`Mixer reset after resume failed at ${lavalinkPlayer.guildId}: ${error instanceof Error ? error.message : String(error)}`
			);
		});

		const untouched =
			createdPlayer.queue.current === lastTrack &&
			createdPlayer.mixerRuntime.transitionSeq === transitionSeq &&
			!isOverrideInFlight(createdPlayer);
		if (!lavalinkPlayer.track && lastTrack && untouched) {
			await this.continueStoppedPlayer(node, createdPlayer, lastTrack, lastSeenTrack ? null : savedPlayer);
		}

		this.logger.debug(`Finished resuming player at ${lavalinkPlayer.guildId} (epoch: ${createdPlayer.currentEpoch})`);
	}

	/**
	 * The server has no song left: it ended, or Lavalink dropped it because voice was gone for a minute. No event will tell the
	 * bot, so a dropped song goes on from its saved position and an ended one is reported here. `saved` is null if it was just seen playing.
	 */
	private async continueStoppedPlayer(node: LavalinkNode, player: CustomPlayer, last: Track, saved: SavedPlayer | null): Promise<void> {
		const encoded = last.encoded;
		if (!encoded) return;
		const { isStream, duration } = last.info;
		const position = saved && !isStream ? this.estimatePosition(saved, 0) : 0;
		if (saved && (isStream || position < duration - SONG_END_MARGIN_MS)) {
			this.logger.info(`Song at ${player.guildId} was dropped while the bot was away, continuing at ${Math.round(position / 1000)}s`);
			player.mixerRuntime.armedStart = { encoded, startMs: position };
			await player.play({ noReplace: true, position: position > 0 ? position : undefined, paused: saved.paused });
			return;
		}
		this.logger.info(`Song at ${player.guildId} ended while the bot was away, moving on`);
		await node['handleEvent']({ op: 'event', type: 'TrackEndEvent', guildId: player.guildId, track: last, reason: 'finished' });
	}

	public async recreateSavedPlayer(
		node: LavalinkNode,
		guildId: string,
		saved: SavedPlayer,
		options: { volume?: number; restoreFilters?: boolean; silentSync?: boolean; resetVoiceState?: boolean } = {}
	): Promise<CustomPlayer> {
		// No await: restoring must be set before the playerCreate handler gets to save.
		const createdPlayer = this.deps.audio.createPlayer({
			guildId,
			voiceChannelId: saved.voiceChannelId,
			textChannelId: saved.textChannelId,
			selfDeaf: saved.options.selfDeaf,
			selfMute: saved.options.selfMute,

			node: node.id,
			...(options.volume !== undefined ? { volume: options.volume } : {}),

			// Partial filters ops overwrite server mixer filters, so send volume via playerOptions.
			applyVolumeAsFilter: false,
			instaUpdateFiltersFix: saved.options.instaUpdateFiltersFix,
			vcRegion: saved.options.vcRegion
		}) as CustomPlayer;
		createdPlayer.restoring = true;

		if (options.resetVoiceState) {
			try {
				await this.resetVoiceSession(createdPlayer);
			} catch (error) {
				createdPlayer.setData('internal_destroywithoutdisconnect', true);
				this.deps.audio.deletePlayer(guildId);
				throw error;
			}
		}
		createdPlayer.relatedTrackHistory.restore(saved.relatedTrackHistory);
		await this.restoreControllerRef(createdPlayer, saved.textChannelId, saved.messageId, `guild ${guildId}`);
		await createdPlayer.connect();
		if (options.restoreFilters) restoreSavedFilters(createdPlayer, saved);
		const sync = createdPlayer.queue.utils.sync(true, false);
		await (options.silentSync ? sync.catch(this.logger.error.bind(this)) : sync);

		return createdPlayer;
	}

	private async restoreControllerRef(
		createdPlayer: CustomPlayer,
		textChannelId: string | null | undefined,
		messageId: string | null | undefined,
		label: string
	): Promise<void> {
		if (!textChannelId || !messageId) return;
		this.logger.debug(`Setting cached controller message and message id for ${label}`);
		const fetchedChannel = await this.deps.client.channels.fetch(textChannelId).catch(() => null);
		if (fetchedChannel && fetchedChannel.isTextBased()) {
			const message = await fetchedChannel.messages.fetch(messageId).catch(() => null);
			this.logger.debug(`Fetched controller message for ${label}`);
			if (message?.editable) {
				createdPlayer.messageId = message.id;
				createdPlayer.controller = message;
			}
		}
	}

	public async restoreFreshSession(node: LavalinkNode): Promise<void> {
		const savedGuildIds = await this.deps.redisStore.getPlayerSaver().listGuildIds();
		if (savedGuildIds.length === 0) return;

		const guildIds = savedGuildIds.filter((guildId) => this.isOwnedByThisShard(guildId));
		const foreignCount = savedGuildIds.length - guildIds.length;
		if (foreignCount > 0) {
			this.logger.info(`Fresh session restore: ignoring ${foreignCount} saved player(s) owned by other shards`);
		}
		if (guildIds.length === 0) return;
		this.logger.info(`Fresh session restore: ${guildIds.length} saved player(s) found`);
		await this.restoreSavedGuilds(node, guildIds);
	}

	private async restoreSavedGuilds(node: LavalinkNode, guildIds: string[]): Promise<void> {
		const playerSaver = this.deps.redisStore.getPlayerSaver();
		const sessionStartedAt = Date.now();
		const serverStartedAt = await this.getServerStartedAt(node);
		type RestoreTask = { guildId: string; arrived: Promise<boolean> };
		const ready: RestoreTask[] = [];
		const pending: RestoreTask[] = [];
		for (const guildId of guildIds) {
			const cached = this.hasGuildArrived(guildId);
			const arrived = cached ? Promise.resolve(true) : this.waitForGuild(guildId);
			(cached ? ready : pending).push({ guildId, arrived });
		}
		const workQueue = [...ready, ...pending];

		const workers = Array.from({ length: Math.min(RESTORE_BATCH_SIZE, workQueue.length) }, async () => {
			for (let task = workQueue.shift(); task !== undefined; task = workQueue.shift()) {
				try {
					await this.restoreFreshGuild(node, task.guildId, playerSaver, sessionStartedAt, task.arrived, serverStartedAt);
				} catch (error) {
					this.logger.error(`Fresh restore failed for guild ${task.guildId}: ${error}`);
				}
			}
		});
		await Promise.all(workers);
	}

	private isOwnedByThisShard(guildId: string): boolean {
		const shardInfo = this.deps.shardInfo;
		if (!shardInfo || shardInfo.shardCount <= 1 || shardInfo.shardIds.length === 0) return true;
		try {
			const shardId = Number((BigInt(guildId) >> 22n) % BigInt(shardInfo.shardCount));
			return shardInfo.shardIds.includes(shardId);
		} catch {
			return true;
		}
	}

	public async restoreFreshGuild(
		node: LavalinkNode,
		guildId: string,
		playerSaver: ReturnType<typeof this.deps.redisStore.getPlayerSaver>,
		sessionStartedAt: number,
		arrived: Promise<boolean>,
		serverStartedAt?: number
	): Promise<void> {
		const saved = await playerSaver.get(guildId);
		if (!saved) return;

		const existingPlayer = this.deps.audio.players.get(guildId);
		const isOrphan = Boolean(existingPlayer && this.orphanPlayers.has(existingPlayer));
		if (existingPlayer) {
			if (existingPlayer.node?.connected && !isOrphan) {
				return;
			}
			this.logger.info(`Dropping orphan player at ${guildId} before fresh session restore`);
			existingPlayer.resettingVoice = true;
			try {
				await existingPlayer.disconnect().catch(() => null);
				existingPlayer.setData('internal_destroywithoutdisconnect', true);
				this.deps.audio.deletePlayer(guildId);
				await cleanupOrphanPlayerRuntime(this.deps, existingPlayer);
			} catch (err) {
				this.logger.debug(`Error while dropping orphan player at ${guildId}: ${err}`);
			} finally {
				existingPlayer.resettingVoice = false;
			}
		}

		const age = saved.savedAt !== undefined ? sessionStartedAt - saved.savedAt : Number.POSITIVE_INFINITY;
		if (age > FRESH_RESTORE_MAX_AGE_MS) {
			this.logger.info(`Discarding stale saved player at ${guildId} (${Math.round(age / 60_000)}min old)`);
			await this.discardSavedPlayer(guildId, saved, playerSaver);
			return;
		}

		if (!(await arrived)) {
			this.logger.info(`Fresh restore deferred at ${guildId}: guild not available after ${GUILD_WAIT_TIMEOUT_MS}ms (records kept)`);
			return;
		}

		if (!(await this.isVoiceChannelOccupied(saved.voiceChannelId))) {
			this.logger.info(`Discarding saved player at ${guildId}: voice channel empty or missing`);
			await this.discardSavedPlayer(guildId, saved, playerSaver);
			return;
		}
		await this.restoreFreshPlayer(node, guildId, saved, { resetVoiceState: isOrphan, serverStartedAt });
	}

	/** Right after login the cache lists every guild as unavailable, with no channels and nobody in voice. */
	private hasGuildArrived(guildId: string): boolean {
		return this.deps.client.guilds.cache.get(guildId)?.available === true;
	}

	private async waitForGuild(guildId: string): Promise<boolean> {
		const deadline = Date.now() + GUILD_WAIT_TIMEOUT_MS;
		while (Date.now() < deadline) {
			if (this.hasGuildArrived(guildId)) return true;
			await delay(GUILD_WAIT_POLL_MS);
		}
		return this.hasGuildArrived(guildId);
	}

	private async resetVoiceSession(player: CustomPlayer): Promise<void> {
		const guildId = player.guildId;
		const guild = this.deps.client.guilds.cache.get(guildId);
		if (!guild?.members.me) throw new Error(`Cannot confirm Discord voice state for guild ${guildId}`);

		player.resettingVoice = true;
		try {
			this.logger.debug(`Resetting Discord voice state for guild ${guildId} before fresh connect`);
			await player.disconnect();

			const deadline = Date.now() + VOICE_LEAVE_TIMEOUT_MS;
			while (guild.members.me?.voice.channelId !== null) {
				if (Date.now() >= deadline)
					throw new Error(`Discord voice leave not confirmed for guild ${guildId} within ${VOICE_LEAVE_TIMEOUT_MS}ms`);
				await delay(VOICE_LEAVE_POLL_MS);
			}
		} finally {
			player.resettingVoice = false;
		}
	}

	public async isVoiceChannelOccupied(channelId: string | null | undefined): Promise<boolean> {
		if (!channelId) return false;
		try {
			const channel = this.deps.client.channels.cache.get(channelId) ?? (await this.deps.client.channels.fetch(channelId).catch(() => null));
			if (channel?.type !== ChannelType.GuildVoice && channel?.type !== ChannelType.GuildStageVoice) return false;
			return channel.members.some((member) => !member.user.bot);
		} catch {
			return false;
		}
	}

	public async discardSavedPlayer(
		guildId: string,
		saved: { textChannelId?: string | null; messageId?: string | null } | null,
		playerSaver: ReturnType<typeof this.deps.redisStore.getPlayerSaver>
	): Promise<void> {
		if (saved?.textChannelId && saved.messageId) {
			const channel = await this.deps.client.channels.fetch(saved.textChannelId).catch(() => null);
			const message = channel?.isTextBased() ? await channel.messages.fetch(saved.messageId).catch(() => null) : null;
			if (message?.deletable) {
				await message.delete().catch(() => null);
			}
		}
		await playerSaver.delete(guildId).catch(() => null);
		await this.deps.redisStore
			.getQueueStore()
			.delete(guildId)
			.catch(() => null);
	}

	public estimatePosition(
		saved: {
			position?: number;
			lastPosition?: number;
			lastPositionChange?: number | null;
			savedAt?: number;
			paused?: boolean;
		},
		serverStartedAt?: number
	): number {
		const base = Math.max(0, saved.lastPosition ?? saved.position ?? 0);
		const at = saved.lastPositionChange ?? saved.savedAt ?? 0;
		if (at <= 0) return 0;
		// A paused player's position does not advance, and a server that restarted since then played nothing.
		if (saved.paused || serverStartedAt === undefined || serverStartedAt > at) return base;
		const elapsed = Math.min(Date.now() - at, VOICE_KEPT_MS);
		return base + Math.max(0, elapsed);
	}

	private async getServerStartedAt(node: LavalinkNode): Promise<number | undefined> {
		try {
			const { uptime } = (await node.fetchStats()) as { uptime: number };
			return Number.isFinite(uptime) ? Date.now() - uptime : undefined;
		} catch (error) {
			this.logger.warn(`Uptime of node ${node.options.id} unavailable, restoring from the saved positions: ${error}`);
			return undefined;
		}
	}

	public async restoreFreshPlayer(
		node: LavalinkNode,
		guildId: string,
		saved: SavedPlayer,
		options: { resetVoiceState?: boolean; serverStartedAt?: number } = {}
	): Promise<void> {
		const createdPlayer = await this.recreateSavedPlayer(node, guildId, saved, { resetVoiceState: options.resetVoiceState ?? false });
		this.deps.mixerService.markFiltersStale(guildId);

		if (!createdPlayer.queue.current) {
			this.logger.info(`Fresh restore: no queue to restore at ${guildId}, discarding`);
			await createdPlayer.destroy('FreshRestoreEmpty').catch(() => null);
			await this.discardSavedPlayer(guildId, saved, this.deps.redisStore.getPlayerSaver());
			return;
		}
		if (typeof saved.currentEpoch === 'number') {
			createdPlayer.currentEpoch = Math.max(createdPlayer.currentEpoch ?? 1, saved.currentEpoch + 10);
		}
		if (createdPlayer.mixerRuntime) {
			createdPlayer.mixerRuntime.lastTargetUid = getTrackUid(getTargetNextTrack(createdPlayer));
		}
		// Merge saved filters before enableMixerFilter so custom filters and mixer filter apply atomically.
		if (saved.filters && Object.keys(saved.filters).length > 0) {
			createdPlayer.filterManager.data = {
				...createdPlayer.filterManager.data,
				...saved.filters
			};
		}
		if (saved.equalizer?.length) createdPlayer.filterManager.equalizerBands = saved.equalizer;
		createdPlayer.filterState = restoreFilterState(createdPlayer.filterManager, saved.filterState);

		await this.deps.mixerService.enableMixerFilter(createdPlayer).catch(() => null);
		await this.deps.mixerService.pushCrossfadeConfig(createdPlayer).catch(() => null);
		await this.deps.mixerService?.reset?.(createdPlayer, createdPlayer.currentEpoch)?.catch(() => null);

		const duration = createdPlayer.queue.current.info.duration ?? 0;
		let position = this.estimatePosition(saved, options.serverStartedAt);
		if (duration > 0) position = Math.min(position, Math.max(0, duration - SONG_END_MARGIN_MS));

		const encoded = createdPlayer.queue.current.encoded;
		// trackStart would otherwise take the restored song for a new one and reset it to 0.
		if (encoded && createdPlayer.mixerRuntime) createdPlayer.mixerRuntime.armedStart = { encoded, startMs: position };

		try {
			await createdPlayer.play({
				noReplace: false,
				position: position > 0 ? position : undefined,
				paused: saved.paused
			});
		} catch (error) {
			// The saved copy is still intact; marking the player lets the next ready drop it and restore again.
			this.orphanPlayers.add(createdPlayer);
			throw error;
		}
		createdPlayer.restoring = false;

		this.logger.info(`Fresh restore finished at ${guildId} (position ${Math.round(position / 1000)}s${saved.paused ? ', paused' : ''})`);
	}

	public clearTimers(): void {
		for (const timer of this.restoreTimers) clearTimeout(timer);
		this.restoreTimers.clear();
	}
}

function restoreSavedFilters(player: CustomPlayer, saved: SavedPlayer): void {
	player.filterManager.data = saved.filters;
	player.filterManager.equalizerBands = saved.equalizer ?? [];
	player.filterState = restoreFilterState(player.filterManager, saved.filterState);
}
